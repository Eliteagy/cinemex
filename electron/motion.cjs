// Motion page renderer: turns a motion (template + props) into a video file with Remotion.
// Overlays (no background) -> WebM VP9 with alpha (the viewer plays it, render.cjs decodes it with
// libvpx-vp9 to keep the alpha). Scenes with a background -> MP4 H.264. Files are cached by a hash of
// everything that changes the picture, so the same motion is never rendered twice.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', 'motion');
const BRAVE = 'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe';

/** Hash of the motion sources: a change in the templates makes a new bundle and new renders. */
function sourceHash() {
  const h = crypto.createHash('sha1');
  for (const f of fs.readdirSync(ROOT).filter((n) => /\.(tsx?|css)$/.test(n)).sort()) h.update(f).update(fs.readFileSync(path.join(ROOT, f)));
  h.update(fs.readdirSync(path.join(ROOT, 'public', 'fonts')).join(','));
  return h.digest('hex').slice(0, 12);
}

/** Validates and normalises a motion request from the renderer (never trust the IPC payload). */
function clean(req) {
  const num = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d);
  const tpl = String(req?.tpl || '');
  if (!/^[a-z0-9_-]{1,40}$/.test(tpl)) throw new Error('Modelo inválido.');
  const props = req?.props && typeof req.props === 'object' ? JSON.parse(JSON.stringify(req.props)) : {};
  if (JSON.stringify(props).length > 20000) throw new Error('Propriedades demasiado grandes.');
  const even = (n) => Math.round(n / 2) * 2;
  return { tpl, props, w: even(num(req?.w, 64, 3840, 1080)), h: even(num(req?.h, 64, 3840, 1920)), fps: Math.round(num(req?.fps, 1, 60, 30)), dur: num(req?.dur, 0.1, 120, 3) };
}

function createMotion(userData) {
  const outDir = path.join(userData, 'motions');
  const bundleDir = path.join(userData, 'motion-bundle');
  let bundling = null;
  let bundleUrl = null;
  let bundleHash = null;

  async function ensureBundle(onProgress) {
    const hash = sourceHash();
    if (bundleUrl && bundleHash === hash) return bundleUrl;
    const dir = path.join(bundleDir, hash);
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      bundleUrl = dir;
      bundleHash = hash;
      return dir;
    }
    if (!bundling) {
      bundling = (async () => {
        const { bundle } = require('@remotion/bundler');
        // Bundled into a fresh folder and renamed when complete: a half-written folder (Windows
        // locks, antivirus) is never taken for a good bundle. One retry on a lock error.
        const make = async (attempt) => {
          const tmp = `${dir}.part-${process.pid}-${attempt}`;
          fs.rmSync(tmp, { recursive: true, force: true });
          try {
            await bundle({
              entryPoint: path.join(ROOT, 'Root.tsx'),
              outDir: tmp,
              publicDir: path.join(ROOT, 'public'),
              onProgress: (p) => onProgress?.({ stage: 'bundle', progress: p / 100 }),
            });
            fs.rmSync(dir, { recursive: true, force: true });
            fs.renameSync(tmp, dir);
          } catch (e) {
            if (attempt < 1 && /EPERM|EBUSY|EACCES/.test(String(e?.message || e))) {
              await new Promise((r) => setTimeout(r, 800));
              return make(attempt + 1);
            }
            throw e;
          }
        };
        await make(0);
        // Old bundles go (a locked one stays until next time).
        for (const d of fs.existsSync(bundleDir) ? fs.readdirSync(bundleDir) : []) {
          if (d === hash) continue;
          try {
            fs.rmSync(path.join(bundleDir, d), { recursive: true, force: true });
          } catch {
            /* in use */
          }
        }
        bundleUrl = dir;
        bundleHash = hash;
        return dir;
      })().finally(() => { bundling = null; });
    }
    return bundling;
  }

  /** Renders (or returns from the cache) one motion. Returns { file, cached, alpha }. */
  async function render(raw, { onProgress, signal } = {}) {
    const m = clean(raw);
    const alpha = !m.props.bg;
    const key = crypto.createHash('sha1').update(sourceHash()).update(JSON.stringify(m)).digest('hex').slice(0, 16);
    fs.mkdirSync(outDir, { recursive: true });
    const file = path.join(outDir, `${m.tpl}-${key}.${alpha ? 'webm' : 'mp4'}`);
    if (fs.existsSync(file) && fs.statSync(file).size > 0) return { file, cached: true, alpha };
    const serveUrl = await ensureBundle(onProgress);
    const { selectComposition, renderMedia, makeCancelSignal } = require('@remotion/renderer');
    const browserExecutable = fs.existsSync(BRAVE) ? BRAVE : null;
    const inputProps = m;
    const composition = await selectComposition({ serveUrl, id: 'Motion', inputProps, browserExecutable });
    const cancel = makeCancelSignal();
    signal?.addEventListener('abort', () => cancel.cancel());
    const tmp = file + '.part' + (alpha ? '.webm' : '.mp4');
    await renderMedia({
      composition,
      serveUrl,
      inputProps,
      browserExecutable,
      codec: alpha ? 'vp9' : 'h264',
      imageFormat: alpha ? 'png' : 'jpeg',
      pixelFormat: alpha ? 'yuva420p' : 'yuv420p',
      crf: alpha ? 20 : 18,
      muted: true,
      outputLocation: tmp,
      cancelSignal: cancel.cancelSignal,
      onProgress: ({ progress }) => onProgress?.({ stage: 'render', progress }),
    });
    fs.renameSync(tmp, file);
    return { file, cached: false, alpha };
  }

  return { render, ensureBundle, outDir };
}

module.exports = { createMotion, clean, sourceHash };
