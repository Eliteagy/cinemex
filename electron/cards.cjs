// Herk motion cards (motion/herk, MIT; see motion/herk/NOTICE.md) rendered to video.
// A hidden Electron window loads the card, the slots/knobs/brand colour are set by a small script placed just
// before the card's own scripts (so the GSAP timeline is built with them), then the paused timeline
// (window.__timelines[id]) is seeked frame by frame and each frame captured -> ffmpeg.
// Opaque cards -> MP4 (H.264); transparent overlays (tier 2) -> WebM VP9 with alpha.
// The window has no Node, a sandbox, its own session, and the network is blocked except Google Fonts.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const W = 1920;
const H = 1080;
const MAX_SECONDS = 20;

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** Slot text: plain text, *word* becomes <em>word</em> (the cards style <em> as the accent). */
function slotHtml(text) {
  return esc(String(text ?? '').slice(0, 400)).replace(/\*([^*]+)\*/g, '<em>$1</em>');
}
/** Default slot text from the index (may hold <em>) -> the *word* form shown in the fields. */
function slotText(html) {
  return String(html ?? '')
    .replace(/<em>/gi, '*')
    .replace(/<\/em>/gi, '*')
    .replace(/<[^>]+>/g, '')
    .replace(/\*\s*$/, (m) => ((String(html).match(/<em>/gi)?.length ?? 0) > (String(html).match(/<\/em>/gi)?.length ?? 0) ? '*' : m));
}
function hexRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

/** The card HTML with Cinemex's setup: <base> for its relative files, brand accent, slots and knobs. */
function prepareHtml(html, card, { slots = {}, knobs = {}, accent = '' } = {}, baseUrl) {
  const set = {};
  for (const s of card.slots ?? []) if (typeof slots[s.name] === 'string') set[s.name] = slotHtml(slots[s.name]);
  const k = {};
  for (const kb of card.knobs ?? []) if (Number.isFinite(Number(knobs[kb.attr]))) k[kb.attr] = Number(knobs[kb.attr]);
  const rgb = hexRgb(accent);
  const style = rgb ? `<style>:root{--accent:${accent};--accent-rgb:${rgb};${card.style === 'vox' ? `--yellow:${accent};` : ''}}</style>` : '';
  const setup = `<script>(function(){var s=${JSON.stringify(set)},k=${JSON.stringify(k)};for(var n in s){document.querySelectorAll('[data-slot="'+n+'"]').forEach(function(e){e.innerHTML=s[n];});}for(var a in k){var e=document.querySelector('['+a+']');if(e)e.setAttribute(a,String(k[a]));}})();</script>`;
  let out = html.replace(/<head>/i, `<head><base href="${esc(baseUrl)}">`);
  out = out.replace(/<\/head>/i, `${style}</head>`);
  const i = out.search(/<script\s+src="[^"]*gsap\.min\.js"/i);
  if (i < 0) throw new Error(`O cartão ${card.id} não carrega o GSAP`);
  return out.slice(0, i) + setup + out.slice(i);
}

function createCards({ root, cacheDir, ffmpeg, electron }) {
  const index = () => JSON.parse(fs.readFileSync(path.join(root, 'index.json'), 'utf8')).cards;
  let cards = null;
  const list = () => (cards ??= index());
  const byId = (id) => {
    const c = list().find((x) => x.id === id);
    if (!c) throw new Error(`Cartão desconhecido: ${id}`);
    return c;
  };
  let sessionReady = false;
  let queue = Promise.resolve();

  function cardSession() {
    const ses = electron.session.fromPartition('cinemex-cards');
    if (!sessionReady) {
      sessionReady = true;
      ses.webRequest.onBeforeRequest((d, cb) => {
        const u = d.url;
        const ok = u.startsWith('file:') || u.startsWith('data:') || u.startsWith('https://fonts.googleapis.com/') || u.startsWith('https://fonts.gstatic.com/');
        cb({ cancel: !ok });
      });
      ses.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
    }
    return ses;
  }

  async function openCard(card, opts) {
    const file = path.join(root, card.file);
    if (!path.resolve(file).startsWith(path.resolve(root) + path.sep)) throw new Error('Caminho de cartão inválido');
    const html = prepareHtml(fs.readFileSync(file, 'utf8'), card, opts, pathToFileURL(path.dirname(file) + path.sep).href);
    fs.mkdirSync(cacheDir, { recursive: true });
    const tmp = path.join(cacheDir, `page-${crypto.randomBytes(6).toString('hex')}.html`);
    fs.writeFileSync(tmp, html);
    const win = windowFor(Boolean(card.transparent));
    try {
      await win.loadFile(tmp);
      const dur = await win.webContents.executeJavaScript(
        `(async () => { await document.fonts.ready; const tl = window.__timelines && window.__timelines[${JSON.stringify(card.comp)}]; if (!tl) return -1; tl.pause(0); return tl.duration(); })()`,
      );
      if (!(dur > 0)) throw new Error(`O cartão ${card.id} não tem animação`);
      return { win, tmp, duration: Math.min(MAX_SECONDS, dur) };
    } catch (e) {
      fs.rmSync(tmp, { force: true });
      throw e;
    }
  }

  // One hidden window per kind, reused: a second window on the same in-memory session fails to load
  // (ERR_FAILED) once the first is destroyed, and reuse is faster. Closed after a minute idle.
  const pool = {};
  let idle = null;
  function windowFor(transparent) {
    clearTimeout(idle);
    const k = transparent ? 'alpha' : 'opaque';
    if (pool[k] && !pool[k].isDestroyed()) return pool[k];
    const win = new electron.BrowserWindow({
      show: false,
      width: W,
      height: H,
      useContentSize: true,
      frame: false,
      transparent,
      backgroundColor: transparent ? '#00000000' : '#000000',
      paintWhenInitiallyHidden: true,
      // Windows shrinks a window taller than the work area: that would squash the 16:9 frame.
      enableLargerThanScreen: true,
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, session: cardSession(), backgroundThrottling: false, zoomFactor: 1 },
    });
    win.setContentSize(W, H);
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    pool[k] = win;
    return win;
  }
  function release() {
    clearTimeout(idle);
    idle = setTimeout(close, 60_000);
    idle.unref?.();
  }
  function close() {
    for (const k of Object.keys(pool)) if (!pool[k].isDestroyed()) pool[k].destroy();
  }

  async function frameAt(win, comp, t) {
    await win.webContents.executeJavaScript(`(() => { window.__timelines[${JSON.stringify(comp)}].seek(${t.toFixed(4)}, false); return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); })()`);
    return win.webContents.capturePage();
  }

  const keyOf = (card, opts, kind) => crypto.createHash('sha1').update(JSON.stringify([card.id, opts.slots ?? {}, opts.knobs ?? {}, opts.accent ?? '', opts.fps ?? 30, kind, 3])).digest('hex').slice(0, 20);

  /** A still of the card (thumbnail or preview), JPEG/PNG path. at = fraction of the animation. */
  function still(id, opts = {}, at = 0.7) {
    const card = byId(id);
    const ext = card.transparent ? 'png' : 'jpg';
    const out = path.join(cacheDir, `${keyOf(card, opts, `still${at}`)}.${ext}`);
    if (fs.existsSync(out)) return Promise.resolve(out);
    const job = queue.then(async () => {
      const { win, tmp, duration } = await openCard(card, opts);
      try {
        const img = (await frameAt(win, card.comp, duration * at)).resize({ width: opts.width || 480 });
        fs.writeFileSync(out, card.transparent ? img.toPNG() : img.toJPEG(82));
        return out;
      } finally {
        release();
        fs.rmSync(tmp, { force: true });
      }
    });
    queue = job.catch(() => {});
    return job;
  }

  /** The animated card -> { path, duration, transparent }. onProgress(0..1). */
  function render(id, opts = {}, { onProgress = () => {}, signal } = {}) {
    const card = byId(id);
    const fps = Math.max(12, Math.min(60, Math.round(Number(opts.fps) || 30)));
    const out = path.join(cacheDir, `${keyOf(card, { ...opts, fps }, 'video')}.${card.transparent ? 'webm' : 'mp4'}`);
    if (fs.existsSync(out) && fs.statSync(out).size > 1000) return Promise.resolve({ path: out, cached: true, transparent: card.transparent });
    const job = queue.then(async () => {
      const { win, tmp, duration } = await openCard(card, opts);
      const frames = Math.max(1, Math.round(duration * fps));
      const part = out + '.part' + path.extname(out);
      const codec = card.transparent ? ['-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '28', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '4'] : ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'medium', '-movflags', '+faststart'];
      const ff = spawn(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(fps), '-i', '-', '-vf', `scale=${W}:${H}:flags=lanczos`, ...codec, '-an', part], { windowsHide: true });
      let err = '';
      ff.stderr.on('data', (d) => (err += d));
      const done = new Promise((res, rej) => {
        ff.on('error', rej);
        ff.on('close', (code) => (code === 0 ? res() : rej(new Error(`ffmpeg: ${err.trim().split('\n').pop() || code}`))));
      });
      try {
        for (let i = 0; i < frames; i++) {
          if (signal?.aborted) throw new Error('Cancelado');
          const png = (await frameAt(win, card.comp, i / fps)).toPNG();
          if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once('drain', r));
          if (i % 10 === 0) onProgress(i / frames);
        }
        ff.stdin.end();
        await done;
        fs.renameSync(part, out);
        onProgress(1);
        return { path: out, cached: false, transparent: card.transparent, duration: frames / fps };
      } catch (e) {
        ff.stdin.destroy();
        ff.kill();
        fs.rmSync(part, { force: true });
        throw e;
      } finally {
        release();
        fs.rmSync(tmp, { force: true });
      }
    });
    queue = job.catch(() => {});
    return job;
  }

  /** Cards for the gallery and the MCP, with slot defaults in the *word* form. */
  function catalog() {
    return list().map((c) => ({ ...c, slots: c.slots.map((s) => ({ ...s, text: slotText(s.text) })) }));
  }

  return { catalog, still, render, close };
}

module.exports = { createCards, prepareHtml, slotHtml, slotText, hexRgb };
