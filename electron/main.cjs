// Cinemex — main process: window, media protocol (with byte ranges for seeking),
// import/transcribe/export through IPC, and the MCP server bridged to the editor UI.
const { app, BrowserWindow, dialog, ipcMain, protocol, shell, nativeTheme } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { importFile, kindOf, peaks, freezeFrame, probe } = require('./media.cjs');
const { ensureSfx, listKit } = require('./sfx.cjs');
const { listDrafts, convertDraft, DRAFTS } = require('./capcut.cjs');
const { transcribe, captionClipsFor } = require('./captions.cjs');
const { createMatteEngine } = require('./matte.cjs');
const { createMotion } = require('./motion.cjs');
const { generateMotions } = require('./motiongen.cjs');
const youtube = require('./youtube.cjs');
const earshot = require('./earshot.cjs');
const { createBrandStore } = require('./brands.cjs');
const imagetools = require('./imagetools.cjs');
const { createReframeEngine } = require('./reframe.cjs');
const { createModelStore } = require('./capmodels.cjs');
const { createLearnStore } = require('./learn.cjs');
const { createMusic } = require('./music.cjs');
const { createMusicOnline } = require('./musiconline.cjs');
const { createBroll } = require('./broll.cjs');
const { createPackStore } = require('./editpacks.cjs');
const { createBatch } = require('./batch.cjs');
const { packShortOptions } = require('../src/lib/editpacks.js');
const effectgen = require('./effectgen.cjs');
const { createEffectLibrary } = require('./effectlib.cjs');
const { findUserFont, listInstalledFonts, findFamily } = require('./fonts.cjs');
const { createStyleStore } = require('./styles.cjs');
const { USER_FONTS } = require('../src/lib/emphasis.js');
const { runExport, setFontCache } = require('./render.cjs');
const { createMcpServer } = require('./mcp.cjs');
const shorts = require('./shorts.cjs');
const dubber = require('./dub.cjs');
const tts = require('./tts.cjs');
const audiomix = require('./audiomix.cjs');
const { askJson } = require('./llm.cjs');
const { createClaudeChat } = require('./claude-chat.cjs');
const { createTeam } = require('./team.cjs');
const { createGptChat, createGeminiChat } = require('./ai-providers.cjs');
const ear = require('./ear.cjs').createEar();
const collab = require('./collab.cjs');
const updater = require('./update.cjs');
const { mapPaths, toShared, fromShared } = require('../src/lib/collab.js');
const { createLibrary } = require('./library.cjs');
const { createAiVideo } = require('./aivideo-gen.cjs');
const { createProxies, needsProxy } = require('./proxy.cjs');
const { createCosts } = require('./costs.cjs');
const { createCards } = require('./cards.cjs');
const { createQc } = require('./qc.cjs');
const { createOpenMontage } = require('./openmontage.cjs');
const { FFMPEG } = require('./bin.cjs');

const ROOT = path.join(__dirname, '..');
const allowed = new Set(); // media files the renderer may stream (imported or from opened projects)
let win = null;
let mcp = null;
let mcpUrl = '';
let mcpToken = '';
let chat = null;
let team = null; // G1's editing team (stopped on quit)
let openMontage = null; // OpenMontage page: the separate engine (electron/openmontage.cjs)
let aiChats = null; // GPT and Gemini chats (cleaned up on quit)
let exportAbort = null;
let proxies = null; // viewer proxies of heavy footage (electron/proxy.cjs), made once the app paths exist
const prox = () =>
  (proxies ??= createProxies({
    dir: path.join(app.getPath('userData'), 'proxies'),
    ffmpeg: require('./bin.cjs').FFMPEG,
    onProgress: (p) => {
      if (p.proxy) allow(p.proxy);
      if (win && !win.isDestroyed()) win.webContents.send('proxy:progress', p);
    },
  }));
let cardsEngine = null; // Herk motion cards renderer (closed on quit)
let costs = null; // cost control of paid AI calls (electron/costs.cjs), made once the app paths exist
const cst = () => (costs ??= createCosts({ dir: app.getPath('userData') }));
let library = null; // Biblioteca page (electron/library.cjs), made once the app paths exist
const lib = () =>
  (library ??= createLibrary({
    file: path.join(app.getPath('userData'), 'biblioteca.json'),
    thumbDir: path.join(app.getPath('userData'), 'thumbs'),
    folders: [
      { dir: path.join(app.getPath('videos'), 'Cinemex Shorts'), kind: 'short', depth: 2 },
      { dir: path.join(app.getPath('videos'), 'Cinemex IA'), kind: 'ia', depth: 0 }, // shots live in subfolders; only finished videos at the top
      { dir: path.join(app.getPath('videos'), 'Cinemex YouTube'), kind: 'fonte', depth: 0 },
      { dir: app.getPath('videos'), kind: 'export', depth: 0 },
    ],
    probe: (p) => require('./media.cjs').probe(p),
    // A third in (max 4 s): exports often open on black or a title card.
    frame: (p, d) => require('./media.cjs').thumbnail({ path: p, kind: 'video', duration: d || 10 }, Math.min(4, (d || 3) / 3)),
  }));

protocol.registerSchemesAsPrivileged([{ scheme: 'ec-media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }]);
app.setName('Cinemex');
// Test mode runs beside the real app: its own profile (lock, token) and discovery file.
if (process.env.ELITE_HIDDEN) app.setPath('userData', path.join(os.tmpdir(), process.env.ELITE_PROFILE && /^[a-z0-9-]{1,40}$/.test(process.env.ELITE_PROFILE) ? process.env.ELITE_PROFILE : 'cinemex-test-profile'));
if (!app.requestSingleInstanceLock()) app.quit();

/**
 * The app was called Elite Cinema until 09/11/2026. On the first start as Cinemex, copy the old
 * data folder (saved caption styles, MCP token, font cache, models, window state, preferences) and
 * the old discovery folder (~/.elite-cinema, with the Mac's Python venv) to the new names. Copies,
 * never moves: the old folders stay as a backup.
 *
 * File by file, never over a file that is already there. A file the old app still has open (it
 * may be running) is skipped and tried again on the next start; only a pass with nothing left
 * writes the marker that stops it.
 */
const SKIP = /^(SingletonLock|SingletonCookie|SingletonSocket|lockfile|DevToolsActivePort|Cache|Code Cache|GPUCache|GPUPersistentCache|GrShaderCache|ShaderCache|DawnCache|DawnGraphiteCache|DawnWebGPUCache)$/i;
const MIGRATED = '.migrated-from-elite-cinema';

function copyMissing(from, to) {
  let failed = 0;
  let entries;
  try {
    entries = fs.readdirSync(from, { withFileTypes: true });
  } catch {
    return 1;
  }
  fs.mkdirSync(to, { recursive: true });
  for (const e of entries) {
    if (SKIP.test(e.name)) continue;
    const src = path.join(from, e.name);
    const dst = path.join(to, e.name);
    if (e.isDirectory()) failed += copyMissing(src, dst);
    else if (e.isFile() && !fs.existsSync(dst)) {
      try {
        fs.copyFileSync(src, dst);
      } catch {
        failed++; // in use by the old app: next start
      }
    }
  }
  return failed;
}

function migrateFromEliteCinema() {
  const pairs = [
    [path.join(app.getPath('appData'), 'Elite Cinema'), app.getPath('userData')],
    [path.join(os.homedir(), '.elite-cinema'), path.join(os.homedir(), '.cinemex')],
  ];
  for (const [from, to] of pairs) {
    try {
      if (!fs.existsSync(from) || fs.existsSync(path.join(to, MIGRATED))) continue;
      const failed = copyMissing(from, to);
      if (failed === 0) fs.writeFileSync(path.join(to, MIGRATED), new Date().toISOString());
      else console.error(`Cinemex: ${failed} old Elite Cinema files are in use; copying them on the next start`);
    } catch (err) {
      console.error('Cinemex: could not copy the old Elite Cinema data', from, err);
    }
  }
}

// After the definitions above (SKIP is a const) and only in the instance that holds the lock.
if (!process.env.ELITE_HIDDEN && app.hasSingleInstanceLock()) migrateFromEliteCinema();

const norm = (p) => path.resolve(p).toLowerCase();
const allow = (p) => allowed.add(norm(p));

function mediaResponse(request) {
  const url = new URL(request.url);
  const file = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
  if (!allowed.has(norm(file)) || !fs.existsSync(file)) return new Response('not allowed', { status: 403 });
  const size = fs.statSync(file).size;
  const type = /\.(mp3)$/i.test(file) ? 'audio/mpeg' : /\.(wav)$/i.test(file) ? 'audio/wav' : /\.(m4a|aac)$/i.test(file) ? 'audio/mp4' : /\.(png)$/i.test(file) ? 'image/png' : /\.(jpe?g)$/i.test(file) ? 'image/jpeg' : /\.(webp)$/i.test(file) ? 'image/webp' : /\.(webm)$/i.test(file) ? 'video/webm' : 'video/mp4';
  const range = /bytes=(\d*)-(\d*)/.exec(request.headers.get('range') || '');
  if (range) {
    const start = range[1] ? Number(range[1]) : 0;
    const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    return new Response(Readable.toWeb(fs.createReadStream(file, { start, end })), {
      status: 206,
      headers: { 'Content-Type': type, 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*' },
    });
  }
  return new Response(Readable.toWeb(fs.createReadStream(file)), { headers: { 'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes' } });
}

async function importPaths(paths) {
  const out = [];
  const errors = [];
  for (const p of paths) {
    try {
      if (!fs.existsSync(p) || !kindOf(p)) throw new Error(`Não existe ou formato não suportado: ${p}`);
      const m = await importFile(p);
      allow(p);
      out.push(m);
    } catch (e) {
      errors.push(e.message);
    }
  }
  return { media: out, errors };
}

function defaultExportPath(name) {
  const dir = app.getPath('videos');
  const base = String(name || 'Cinemex').replace(/[<>:"/\\|?*]+/g, ' ').trim() || 'Cinemex';
  let file = path.join(dir, `${base}.mp4`);
  for (let i = 2; fs.existsSync(file); i++) file = path.join(dir, `${base} (${i}).mp4`);
  return file;
}

// ------------------------------------------------------------------ MCP bridge to the editor UI
const pending = new Map();
function callEditor(name, args, agent) {
  if (!win || win.isDestroyed()) return Promise.reject(new Error('O Cinemex não tem janela aberta'));
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error('O editor demorou demasiado a responder'));
    }, 45 * 60_000);
    pending.set(id, { resolve, reject, timer });
    win.webContents.send('mcp:call', { id, name, args, agent });
  });
}
ipcMain.on('mcp:result', (_e, { id, ok, result, error }) => {
  const p = pending.get(id);
  if (!p) return;
  pending.delete(id);
  clearTimeout(p.timer);
  ok ? p.resolve(result) : p.reject(new Error(error || 'falhou'));
});

async function startMcp() {
  const dataDir = app.getPath('userData');
  const tokenFile = path.join(dataDir, 'mcp-token.txt');
  if (!fs.existsSync(tokenFile)) fs.writeFileSync(tokenFile, crypto.randomBytes(24).toString('hex'), { mode: 0o600 });
  const token = fs.readFileSync(tokenFile, 'utf8').trim();
  mcpToken = token;
  mcp = createMcpServer({ token, call: callEditor, version: app.getVersion() });
  const port = await mcp.listen(Number(process.env.ELITE_MCP_PORT) || 4545);
  mcpUrl = `http://127.0.0.1:${port}/mcp`;
  // Discovery file for clients (no token inside; the token stays in its own file).
  const disc = process.env.ELITE_DISCOVERY_DIR || path.join(os.homedir(), '.cinemex');
  fs.mkdirSync(disc, { recursive: true });
  fs.writeFileSync(path.join(disc, 'mcp.json'), JSON.stringify({ url: mcpUrl, tokenFile }, null, 2));
}

// ------------------------------------------------------------------ IPC
function handlers() {
  ipcMain.handle('media:import-dialog', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Importar media',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Média', extensions: ['mp4', 'mov', 'm4v', 'mkv', 'webm', 'avi', 'mts', 'mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'png', 'jpg', 'jpeg', 'webp'] }],
    });
    return r.canceled ? { media: [], errors: [] } : importPaths(r.filePaths);
  });
  ipcMain.handle('media:import', (_e, paths) => importPaths((Array.isArray(paths) ? paths : []).map(String).slice(0, 200)));
  ipcMain.handle('media:allow', (_e, paths) => {
    for (const p of Array.isArray(paths) ? paths : []) if (kindOf(String(p))) allow(String(p));
    return true;
  });
  ipcMain.handle('captions:transcribe', (_e, file, opts = {}) => {
    if (!allowed.has(norm(file))) throw new Error('Media não importada');
    const o = opts && typeof opts === 'object' ? opts : {};
    return transcribe(file, { language: String(o.language || 'pt').slice(0, 8), model: o.model ? String(o.model) : undefined, translate: Boolean(o.translate), prompt: o.prompt ? String(o.prompt) : undefined });
  });
  // User fonts (installed on this PC, personal licences): bytes for the preview's FontFace.
  const fontCache = path.join(app.getPath('userData'), 'font-cache.json');
  setFontCache(fontCache);
  ipcMain.handle('fonts:list', () => listInstalledFonts(fontCache).map((f) => ({ family: f.family, user: f.user, upem: f.upem, a: f.a, d: f.d })));
  ipcMain.handle('fonts:file', (_e, family) => {
    const f = findFamily(String(family), fontCache);
    return f?.regular ? fs.readFileSync(f.regular) : null;
  });
  const styleStore = createStyleStore(path.join(app.getPath('userData'), 'caption-styles.json'));
  ipcMain.handle('styles:list', () => styleStore.list());
  ipcMain.handle('styles:save', (_e, id, style) => styleStore.save(id ?? null, style));
  ipcMain.handle('styles:delete', (_e, id) => styleStore.delete(String(id)));
  ipcMain.handle('fonts:user', (_e, name) => {
    const u = USER_FONTS[String(name)];
    const f = u && findUserFont(u.file);
    return f ? fs.readFileSync(f.file) : null;
  });
  ipcMain.handle('captions:clips', (_e, clip, words, opts) => captionClipsFor(clip, words, opts));
  // Person matte for a "Pessoa" mask (captions behind the person). Progress and status go to the UI.
  const matteEngine = createMatteEngine(app.getPath('userData'));
  ipcMain.handle('matte:run', async (e, req = {}) => {
    const file = String(req.file || '');
    if (!allowed.has(norm(file))) throw new Error('Media não importada');
    const tin = Math.max(0, Number(req.tin) || 0);
    const tout = Number(req.tout);
    if (!(tout > tin)) throw new Error('Intervalo do clip inválido');
    const pt = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : null);
    const send = (msg) => !e.sender.isDestroyed() && e.sender.send('matte:progress', msg);
    const out = await matteEngine.matte(
      { file, tin, tout, x: pt(req.x), y: pt(req.y) },
      { onProgress: (p) => send({ id: req.id, progress: p }), onStatus: (status) => send({ id: req.id, status }) },
    );
    allow(out);
    return out;
  });
  // Motion page: Remotion render of a template (cached by hash); the file becomes a normal media clip.
  const motionEngine = createMotion(app.getPath('userData'));
  let motionAbort = null;
  ipcMain.handle('motion:render', async (e, req = {}) => {
    motionAbort?.abort();
    const ac = new AbortController();
    motionAbort = ac;
    const send = (msg) => !e.sender.isDestroyed() && e.sender.send('motion:progress', { id: req.id, ...msg });
    try {
      const out = await motionEngine.render(req, { signal: ac.signal, onProgress: send, engine: req?.engine === 'raea' ? 'raea' : 'remotion' });
      allow(out.file);
      return out;
    } finally {
      if (motionAbort === ac) motionAbort = null;
    }
  });
  ipcMain.handle('motion:cancel', () => motionAbort?.abort());
  // Herk motion cards (electron/cards.cjs, motion/herk): gallery stills and the animated card as media.
  const herkCards = createCards({ root: path.join(ROOT, 'motion', 'herk'), cacheDir: path.join(app.getPath('userData'), 'cards'), ffmpeg: require('./bin.cjs').FFMPEG, electron: require('electron') });
  cardsEngine = herkCards;
  let cardsAbort = null;
  const cardOpts = (o) => {
    const x = o && typeof o === 'object' ? o : {};
    const strs = (v) => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).filter(([, s]) => typeof s === 'string').map(([k, s]) => [k, s.slice(0, 400)]));
    const nums = (v) => Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).filter(([, n]) => Number.isFinite(Number(n))).map(([k, n]) => [k, Number(n)]));
    return { slots: strs(x.slots), knobs: nums(x.knobs), accent: /^#[0-9a-f]{6}$/i.test(String(x.accent || '')) ? x.accent : '', fps: Number(x.fps) || 30, width: Number(x.width) || undefined };
  };
  ipcMain.handle('cards:list', () => herkCards.catalog());
  ipcMain.handle('cards:still', async (_e, id, o, at) => {
    const f = await herkCards.still(String(id), cardOpts(o), Math.max(0, Math.min(1, Number(at) || 0.7)));
    allow(f);
    return f;
  });
  ipcMain.handle('cards:render', async (e, id, o) => {
    cardsAbort?.abort();
    const ac = new AbortController();
    cardsAbort = ac;
    try {
      const r = await herkCards.render(String(id), cardOpts(o), { signal: ac.signal, onProgress: (p) => !e.sender.isDestroyed() && e.sender.send('cards:progress', { id, p }) });
      allow(r.path);
      return r;
    } finally {
      if (cardsAbort === ac) cardsAbort = null;
    }
  });
  ipcMain.handle('cards:cancel', () => cardsAbort?.abort());
  // Post-render review (electron/qc.cjs): only files the app may read (exports, imported media).
  const qc = createQc({ ffmpeg: require('./bin.cjs').FFMPEG, ffprobe: require('./bin.cjs').FFPROBE });
  ipcMain.handle('qc:review', async (_e, file, ctx = {}) => {
    const f = String(file || '');
    if (!allowed.has(norm(f))) throw new Error('Ficheiro não permitido');
    const r = await qc.review(f, { expectedDuration: Number(ctx?.expectedDuration) || 0, captions: Number.isFinite(Number(ctx?.captions)) ? Number(ctx.captions) : null, speech: Boolean(ctx?.speech), sheet: Number(ctx?.sheet) || 0 });
    for (const fr of r.frames) allow(fr.file);
    return r;
  });
  ipcMain.handle('motion:raea', () => Boolean(require('./motion.cjs').findRaea()));
  // "Prender ao cenário": render the picture under the motion (sub-project from src/lib/trackrange.js),
  // then follow the point with engine/track.py (OpenCV, in the matte venv).
  ipcMain.handle('motion:track', async (e, sub, x, y, quad) => {
    const send = (msg) => !e.sender.isDestroyed() && e.sender.send('motion:progress', msg);
    const px = Number(x);
    const py = Number(y);
    if (!sub || !Array.isArray(sub.tracks) || !(px >= 0 && px <= 1) || !(py >= 0 && py <= 1)) throw new Error('Pedido inválido');
    for (const t of sub.tracks) for (const c of t.clips || []) if (c.mediaId) {
      const m = (sub.media || []).find((mm) => mm.id === c.mediaId);
      if (!m || !allowed.has(norm(m.path))) throw new Error('Média não autorizada');
    }
    // OpenCV from the matte venv (this profile's, else the main Cinemex one).
    const { venvPython } = require('./bin.cjs');
    const venvPy = [path.join(app.getPath('userData'), 'matte-venv'), path.join(app.getPath('appData'), 'Cinemex', 'matte-venv')].map(venvPython).find((p) => fs.existsSync(p));
    if (!venvPy) throw new Error('Falta o motor de visão (usa uma vez "Recortar pessoa" para o instalar).');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cmx-track-'));
    try {
      const file = path.join(dir, 'under.mp4');
      send({ stage: 'render', progress: 0, note: 'A preparar o vídeo por baixo…' });
      await runExport(sub, file, { encoder: 'libx264', quality: 'leve', onProgress: (p) => send({ stage: 'render', progress: 0.7 * (Number(p?.progress ?? p) || 0) }) });
      send({ stage: 'render', progress: 0.75, note: 'A seguir o ponto…' });
      const out = await new Promise((res, rej) =>
        require('node:child_process').execFile(venvPy, ['-E', '-P', path.join(__dirname, '..', 'engine', 'track.py'), file, ...(Array.isArray(quad) && quad.length === 4 && quad.every((p) => Array.isArray(p) && p.every((v) => Number.isFinite(Number(v)) && Number(v) >= -0.5 && Number(v) <= 1.5)) ? ['--quad', quad.flat().map(Number).join(',')] : [String(px), String(py)])], { windowsHide: true, timeout: 600_000, maxBuffer: 16 * 1024 * 1024 }, (err, o, se) => (err ? rej(new Error(`Seguir: ${String(se || err.message).trim().split('\n').pop()}`)) : res(String(o)))),
      );
      const j = JSON.parse(out);
      if (j.error) throw new Error(j.error);
      return j;
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  let motionGenAbort = null;
  ipcMain.handle('motion:generate', async (e, request, opts = {}) => {
    motionGenAbort?.abort();
    const ac = new AbortController();
    motionGenAbort = ac;
    const catalogue = Array.isArray(opts.catalogue) ? opts.catalogue.slice(0, 60) : [];
    const canvas = { w: Number(opts.canvas?.w) || 1080, h: Number(opts.canvas?.h) || 1920 };
    const providers = Array.isArray(opts.providers) ? opts.providers.map(String) : undefined;
    try {
      return await generateMotions(String(request || ''), { providers, catalogue, canvas, style: String(opts.style || '').slice(0, 400), signal: ac.signal, onResult: (r) => !e.sender.isDestroyed() && e.sender.send('motion:genresult', r) });
    } finally {
      if (motionGenAbort === ac) motionGenAbort = null;
    }
  });
  ipcMain.handle('motion:gencancel', () => motionGenAbort?.abort());
  // YouTube tab (Cut page): link -> video in Vídeos\Cinemex YouTube, imported into the project.
  let ytAbort = null;
  ipcMain.handle('youtube:download', async (e, url) => {
    ytAbort?.abort();
    const ac = new AbortController();
    ytAbort = ac;
    try {
      const r = await youtube.download(url, path.join(app.getPath('videos'), 'Cinemex YouTube'), { signal: ac.signal, onProgress: (p) => !e.sender.isDestroyed() && e.sender.send('youtube:progress', p) });
      const imp = await importPaths([r.file]);
      return { ...r, media: imp.media[0] ?? null, errors: imp.errors };
    } finally {
      if (ytAbort === ac) ytAbort = null;
    }
  });
  ipcMain.handle('youtube:cancel', () => ytAbort?.abort());
  ipcMain.handle('youtube:version', () => youtube.version());
  ipcMain.handle('youtube:outdir', (_e, title) => path.join(app.getPath('videos'), 'Cinemex Shorts', youtube.safeName(title)));
  ipcMain.handle('export:run', async (_e, project, opts = {}) => {
    // A draft (review_draft) is one small file in the app's data folder, replaced each time: the edit can
    // be looked at without an export of the Gui's.
    const draft = opts.draft === true;
    let out = draft ? path.join(app.getPath('userData'), 'rascunho', 'rascunho.mp4') : opts.path;
    if (draft) fs.mkdirSync(path.dirname(out), { recursive: true });
    if (!out && opts.ask !== false) {
      const r = await dialog.showSaveDialog(win, { title: 'Exportar vídeo', defaultPath: defaultExportPath(project.name), filters: [{ name: 'Vídeo MP4', extensions: ['mp4'] }] });
      if (r.canceled) return null;
      out = r.filePath;
    }
    out = out || defaultExportPath(project.name);
    if (!/\.mp4$/i.test(out)) out += '.mp4';
    exportAbort = new AbortController();
    try {
      const res = await runExport(project, out, {
        encoder: opts.gpu ? (process.platform === 'darwin' ? 'h264_videotoolbox' : 'h264_nvenc') : 'libx264',
        quality: ['alta', 'media', 'leve'].includes(opts.quality) ? opts.quality : 'alta',
        signal: exportAbort.signal,
        onProgress: (p) => win?.webContents.send('export:progress', p),
      });
      try {
        if (!draft) lib().add(out, 'export', { project: project?.name || '' });
      } catch {
        /* the library is a convenience: never fail an export for it */
      }
      allow(out); // the post-render review (qc:review) and the preview may read the export
      return res;
    } finally {
      exportAbort = null;
    }
  });
  ipcMain.handle('export:cancel', () => exportAbort?.abort());
  // AI (VideoCraft features): one-shot Claude calls without tools; prompts built in src/lib/aivideo.js.
  let aiAbort = null;
  ipcMain.handle('ai:ask', async (_e, prompt, opts = {}) => {
    aiAbort = new AbortController();
    try {
      return await askJson(String(prompt).slice(0, 400_000), { model: ['opus', 'sonnet', 'haiku'].includes(opts.model) ? opts.model : 'sonnet', signal: aiAbort.signal });
    } finally {
      aiAbort = null;
    }
  });
  ipcMain.handle('ai:hotclips', async (e, words, opts = {}) => {
    aiAbort = new AbortController();
    try {
      return await shorts.findHotclips(words, { count: opts.count, min: opts.min, max: opts.max, chapters: opts.chapters, context: typeof opts.context === 'string' ? opts.context.slice(0, 4000) : '', model: opts.model, signal: aiAbort.signal, onProgress: (p) => !e.sender.isDestroyed() && e.sender.send('ai:progress', p) });
    } finally {
      aiAbort = null;
    }
  });
  ipcMain.handle('ai:cancel', () => aiAbort?.abort());
  ipcMain.handle('dub:voices', () => dubber.listVoices());
  ipcMain.handle('tts:voices', () => tts.voices());
  ipcMain.handle('tts:speak', async (e, req) => {
    const r = await tts.speak(req, path.join(app.getPath('userData'), 'voices'), cst());
    allow(r.file); // G1 plays its answer straight away
    return r;
  });
  ipcMain.handle('dub:run', async (e, cues, opts = {}) => {
    const dir = path.join(app.getPath('userData'), 'dubs');
    fs.mkdirSync(dir, { recursive: true });
    const out = path.join(dir, `dobragem-${Date.now()}.wav`);
    // ElevenLabs is paid: cost control on the characters to speak (warns, or blocks in 'limite' mode).
    const chars = (Array.isArray(cues) ? cues.slice(0, 2000) : []).reduce((n, c) => n + String(c?.text ?? '').length, 0);
    const usd = cst().estimate('tts', { chars }).usd ?? 0;
    const g = cst().gate(usd, {}, { canConfirm: false });
    aiAbort = new AbortController();
    try {
      const plan = await dubber.dub(Array.isArray(cues) ? cues.slice(0, 2000) : [], {
        outFile: out,
        total: Math.max(1, Number(opts.total) || 0),
        voiceId: typeof opts.voiceId === 'string' && opts.voiceId ? opts.voiceId : undefined,
        maxSpeed: Math.max(1, Math.min(2, Number(opts.maxSpeed) || 1.5)),
        workDir: os.tmpdir(),
        signal: aiAbort.signal,
        onProgress: (p) => !e.sender.isDestroyed() && e.sender.send('ai:progress', p),
      });
      allow(out);
      cst().record({ usd, service: 'elevenlabs', model: 'tts', kind: 'dobragem', note: `${chars} caracteres` });
      return { ...(g.warn ? { warn: g.warn } : {}), file: out, lines: plan.length, sped: plan.filter((x) => x.speed > 1).length, overflow: plan.filter((x) => x.overflow).length };
    } finally {
      aiAbort = null;
    }
  });
  const reframeEngine = createReframeEngine(app.getPath('userData'));
  const capmodels = createModelStore(path.join(app.getPath('userData'), 'caption-models.json'));
  const effectLib = createEffectLibrary(path.join(app.getPath('userData'), 'effects-library.json'));
  let effectAbort = null;
  ipcMain.handle('effects:generate', async (e, category, request, opts = {}) => {
    effectAbort?.abort();
    effectAbort = new AbortController();
    const providers = Array.isArray(opts.providers) ? opts.providers.filter((p) => effectgen.PROVIDERS.includes(p)) : effectgen.PROVIDERS;
    let image;
    if (opts.imagePath) {
      const f = String(opts.imagePath);
      if (!/\.(jpe?g|png)$/i.test(f) || !fs.existsSync(f) || fs.statSync(f).size > 8_000_000) throw new Error('A imagem de referência tem de ser JPG ou PNG até 8 MB');
      image = fs.readFileSync(f);
    }
    return effectgen.generateEffects(String(category), String(request || '').slice(0, 600), {
      image,
      providers,
      ctx: { canvas: opts.canvas, clipDuration: Number(opts.clipDuration) || undefined },
      signal: effectAbort.signal,
      onResult: (r) => !e.sender.isDestroyed() && e.sender.send('effects:result', r),
    });
  });
  ipcMain.handle('effects:cancel', () => effectAbort?.abort());
  ipcMain.handle('effects:pickImage', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Imagem de referência (print de um vídeo)', properties: ['openFile'], filters: [{ name: 'Imagem', extensions: ['jpg', 'jpeg', 'png'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    allow(r.filePaths[0]);
    return r.filePaths[0];
  });
  const thumbDir = path.join(app.getPath('userData'), 'thumbs');
  /** Saves a viewer snapshot (data:image/jpeg;base64, max 400 KB) as thumbs/<id>.jpg. */
  const saveThumb = (id, dataUrl) => {
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
    if (!m || !/^[a-z0-9-]{1,60}$/.test(id)) return;
    const buf = Buffer.from(m[1], 'base64');
    if (buf.length > 400_000 || buf[0] !== 0xff || buf[1] !== 0xd8) return;
    fs.mkdirSync(thumbDir, { recursive: true });
    fs.writeFileSync(path.join(thumbDir, `${id}.jpg`), buf);
  };
  const withThumb = (x) => {
    const f = path.join(thumbDir, `${x.id}.jpg`);
    if (!fs.existsSync(f)) return x;
    allow(f);
    return { ...x, thumb: f };
  };
  ipcMain.handle('effects:list', () => effectLib.list().map(withThumb));
  ipcMain.handle('effects:save', (_e, recipe, name, thumb) => {
    const r = effectLib.save(recipe, typeof name === 'string' ? name : undefined);
    if (thumb) saveThumb(r.id, thumb);
    return withThumb(r);
  });
  ipcMain.handle('effects:rename', (_e, id, name) => effectLib.rename(String(id), String(name)));
  ipcMain.handle('effects:delete', (_e, id) => {
    fs.rmSync(path.join(thumbDir, `${String(id).replace(/[^a-z0-9-]/g, '')}.jpg`), { force: true });
    return effectLib.delete(String(id));
  });
  const learn = createLearnStore(path.join(app.getPath('userData'), 'learned.json'));
  const musicLib = createMusic({ folder: path.join(app.getPath('music'), 'Cinemex'), cacheDir: path.join(app.getPath('userData'), 'music'), spend: cst() });
  ipcMain.handle('music:library', async () => {
    const list = await musicLib.library();
    list.forEach((x) => allow(x.path));
    return { folder: musicLib.folder, tracks: list };
  });
  ipcMain.handle('music:pick', async (e, mood, seed) => {
    const t = await musicLib.pick(String(mood || 'media'), { seed: String(seed || ''), onStatus: (s) => !e.sender.isDestroyed() && e.sender.send('matte:progress', { status: s }) });
    if (t) allow(t.path);
    return t;
  });
  ipcMain.handle('music:open', () => shell.openPath(musicLib.folder));
  // Música library: Openverse search (CC0 / PD / CC BY / CC BY-SA only), downloads into Música\Cinemex\Online.
  const musicOnline = createMusicOnline({ folder: musicLib.folder });
  const status = (e) => (s) => !e.sender.isDestroyed() && e.sender.send('matte:progress', { status: s });
  ipcMain.handle('music:search', async (_e, q, opts) => {
    const r = await musicOnline.search(String(q ?? '').slice(0, 120), { mood: opts?.mood ?? null, page: Number(opts?.page) || 1 });
    return r;
  });
  ipcMain.handle('music:download', async (e, id, mood) => {
    const r = await musicOnline.download(String(id), { mood: mood ?? null, onStatus: status(e) });
    allow(r.path);
    return r;
  });
  ipcMain.handle('music:starter', async (e) => {
    const r = await musicOnline.starter({ onStatus: status(e) });
    r.tracks.forEach((x) => allow(x.path));
    return r;
  });
  // Favourite sounds and tracks of the libraries (ids for SFX, file paths for music): for every project.
  const favsFile = path.join(app.getPath('userData'), 'biblioteca-favs.json');
  ipcMain.handle('lib:favs:get', () => {
    try {
      const d = JSON.parse(fs.readFileSync(favsFile, 'utf8'));
      return { sfx: Array.isArray(d.sfx) ? d.sfx.map(String) : [], music: Array.isArray(d.music) ? d.music.map(String) : [] };
    } catch {
      return { sfx: [], music: [] };
    }
  });
  ipcMain.handle('lib:favs:set', (_e, favs) => {
    const clean = (a) => (Array.isArray(a) ? [...new Set(a.map(String))].slice(0, 2000) : []);
    fs.writeFileSync(favsFile, JSON.stringify({ sfx: clean(favs?.sfx), music: clean(favs?.music) }));
    return true;
  });
  ipcMain.handle('publish:open', (_e, network) => {
    const url = { instagram: 'https://www.instagram.com/', tiktok: 'https://www.tiktok.com/tiktokstudio/upload', youtube: 'https://studio.youtube.com/' }[String(network)];
    if (!url) return false;
    const brave = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe');
    if (process.platform === 'win32' && fs.existsSync(brave)) require('node:child_process').spawn(brave, [url], { detached: true, stdio: 'ignore' }).unref();
    else shell.openExternal(url);
    return true;
  });
  const brollSrc = createBroll({ folder: path.join(app.getPath('videos'), 'B-roll'), cacheDir: path.join(app.getPath('userData')), keyFile: path.join(app.getPath('userData'), 'pexels.key') });
  // Vídeo IA (electron/aivideo-gen.cjs): brief -> plan -> shots (Replicate, or Pexels stock for free).
  const aiVideo = createAiVideo({
    keyFile: path.join(app.getPath('userData'), 'replicate.key'),
    outRoot: path.join(app.getPath('videos'), 'Cinemex IA'),
    askJson: (prompt) => askJson(prompt, { model: 'sonnet', timeoutMs: 180_000 }),
    stock: (q, o) => {
      if (!brollSrc.hasPexels()) throw new Error('Falta a chave Pexels (ficheiro pexels.key nos dados do Cinemex, ou PEXELS_API_KEY).');
      return brollSrc.pexels(q, o);
    },
    spend: cst(),
  });
  let aiVideoAbort = null;
  // OpenMontage (separate AGPL program): narrow handlers; the renderer never sees the CLI, its env or the key.
  openMontage = createOpenMontage({
    dir: path.join(process.env.LOCALAPPDATA || app.getPath('userData'), 'Cinemex', 'openmontage'),
    userData: app.getPath('userData'),
    outDir: path.join(app.getPath('videos'), 'Cinemex OpenMontage'),
    installer: path.join(ROOT, 'tools', 'install-openmontage.ps1'),
    ffmpegDir: path.isAbsolute(FFMPEG) ? path.dirname(FFMPEG) : undefined,
    getReplicateKey: () => aiVideo.key(),
    recordCost: (e) => cst().record(e),
    send: (ev) => win && !win.isDestroyed() && win.webContents.send('om:event', ev),
  });
  const omState = (id) => {
    const s = openMontage.state(String(id));
    for (const x of s.scenes) if (x.thumb) allow(x.thumb);
    s.renders.forEach(allow);
    return s;
  };
  ipcMain.handle('om:status', () => openMontage.status());
  ipcMain.handle('om:install', () => openMontage.install());
  ipcMain.handle('om:list', () => {
    const list = openMontage.list();
    for (const x of list) if (x.thumb) allow(x.thumb);
    return list;
  });
  ipcMain.handle('om:state', (_e, id) => omState(id));
  ipcMain.handle('om:start', (_e, a) => openMontage.start(a && typeof a === 'object' ? a : {}));
  ipcMain.handle('om:reply', (_e, id, a) => openMontage.reply(String(id), a && typeof a === 'object' ? a : {}));
  ipcMain.handle('om:cancel', () => openMontage.cancel());
  ipcMain.handle('om:import', (_e, id, mode) => openMontage.importProject(String(id), mode === 'assets' ? 'assets' : 'video'));
  ipcMain.handle('aivideo:estimate', (_e, plan, model) => aiVideo.estimate(plan, String(model || '')));
  // Cost control panel (Definições > Custos) and the MCP estimate_cost / get_spend tools.
  ipcMain.handle('costs:summary', () => cst().summary());
  ipcMain.handle('costs:set-config', (_e, c) => cst().setConfig(c && typeof c === 'object' ? c : {}));
  ipcMain.handle('costs:set-prices', (_e, p) => cst().setPrices(p));
  ipcMain.handle('costs:set-project', (_e, name) => cst().setProject(name));
  ipcMain.handle('costs:clear', () => cst().clear());
  ipcMain.handle('costs:estimate', (_e, kind, a) => {
    const e = cst().estimate(String(kind || ''), a && typeof a === 'object' ? a : {});
    return e.usd === null ? e : { ...e, ...cst().check(e.usd) };
  });
  // Proxies: the renderer sends the project's media; only heavy, allowed video files get one.
  const proxyList = (list) => (Array.isArray(list) ? list : []).filter((m) => m && typeof m.path === 'string' && allowed.has(norm(m.path)));
  ipcMain.handle('proxy:auto', (_e, list) => {
    const heavy = proxyList(list).filter(needsProxy);
    prox().make(heavy);
    return prox().status();
  });
  ipcMain.handle('proxy:make', (_e, list) => {
    prox().make(proxyList(list).filter((m) => m.kind === 'video'));
    return prox().status();
  });
  ipcMain.handle('proxy:status', () => {
    const st = prox().status();
    for (const v of Object.values(st)) if (v.proxy) allow(v.proxy);
    return { files: st, bytes: prox().size(), busy: prox().busy() };
  });
  ipcMain.handle('proxy:cancel', () => prox().cancel());
  ipcMain.handle('proxy:remove', (_e, paths) => prox().remove(Array.isArray(paths) ? paths.map(String) : null));
  ipcMain.handle('aivideo:status', () => ({ replicate: aiVideo.hasKey(), pexels: brollSrc.hasPexels(), models: aiVideo.models(), folder: path.join(app.getPath('videos'), 'Cinemex IA') }));
  ipcMain.handle('aivideo:set-key', (_e, k) => aiVideo.setKey(k));
  ipcMain.handle('aivideo:plan', (_e, brief, opts) => aiVideo.plan(String(brief || ''), opts || {}));
  ipcMain.handle('aivideo:generate', async (e, plan, opts = {}) => {
    aiVideoAbort?.abort();
    const ac = new AbortController();
    aiVideoAbort = ac;
    try {
      const r = await aiVideo.generate(plan, { model: String(opts.model || ''), confirm: opts.confirm === true, signal: ac.signal, onProgress: (p) => !e.sender.isDestroyed() && e.sender.send('aivideo:progress', p) });
      for (const s of r.shots) if (s.path) allow(s.path);
      return r;
    } finally {
      if (aiVideoAbort === ac) aiVideoAbort = null;
    }
  });
  ipcMain.handle('aivideo:cancel', () => aiVideoAbort?.abort());
  ipcMain.handle('broll:open', () => shell.openPath(brollSrc.folder));
  ipcMain.handle('broll:status', () => ({ folder: brollSrc.folder, pexels: brollSrc.hasPexels() }));
  ipcMain.handle('broll:plan', async (e, words, from, to) => {
    const list = await shorts.planBroll(Array.isArray(words) ? words : [], Number(from) || 0, Number(to) || 0, { brollSrc, ask: (prompt, model) => askJson(String(prompt).slice(0, 200_000), { model }) }, (status) => !e.sender.isDestroyed() && e.sender.send('matte:progress', { status }));
    list.forEach((x) => allow(x.path));
    return list;
  });
  ipcMain.handle('learn:get', () => learn.get());
  ipcMain.handle('learn:word', (_e, from, to) => learn.addWord(from, to));
  ipcMain.handle('learn:keyword', (_e, block, word) => learn.addKeyword(String(block), String(word)));
  ipcMain.handle('learn:remove', (_e, kind, i) => learn.remove(String(kind), Number(i)));
  ipcMain.handle('learn:clear', () => learn.clear());
  const packs = createPackStore(path.join(app.getPath('userData'), 'edit-packs.json'));
  ipcMain.handle('packs:list', () => packs.list().map(withThumb));
  ipcMain.handle('packs:save', (_e, id, pack, thumb) => {
    const r = packs.save(id ?? null, pack);
    if (thumb) saveThumb(r.id, thumb);
    return r;
  });
  ipcMain.handle('packs:delete', (_e, id) => packs.delete(String(id)));
  ipcMain.handle('capmodels:list', () => capmodels.list().map(withThumb));
  ipcMain.handle('capmodels:save', (_e, id, model, thumb) => {
    const r = capmodels.save(id ?? null, model);
    if (thumb) saveThumb(r.id, thumb);
    return r;
  });
  ipcMain.handle('capmodels:delete', (_e, id) => capmodels.delete(String(id)));
  ipcMain.handle('face:detect', async (e, req = {}) => {
    const file = String(req.file || '');
    if (!allowed.has(norm(file))) throw new Error('Media não importada');
    const tin = Math.max(0, Number(req.tin) || 0);
    const tout = Number(req.tout);
    if (!(tout > tin)) throw new Error('Intervalo do clip inválido');
    return reframeEngine.detect({ file, tin, tout, srcW: Number(req.w), srcH: Number(req.h) }, { onStatus: (status) => !e.sender.isDestroyed() && e.sender.send('matte:progress', { id: req.id, status }) });
  });
  /** The shorts builder options from the panel / MCP choices (a pack sets every edit option). */
  const shortsOptions = (opts, e) => {
    const fromPack = opts.pack ? packShortOptions(packs.resolve(opts.pack)) : null;
    if (fromPack) opts = { ...opts, ...fromPack, layout: undefined };
    return {
      style: typeof opts.style === 'string' ? opts.style : 'felipe',
      reframe: ['fit', 'face'].includes(opts.reframe) ? opts.reframe : 'cover',
      reframer: reframeEngine,
      ask: (prompt, model) => askJson(String(prompt).slice(0, 200_000), { model, signal: exportAbort?.signal }),
      review: opts.review !== false,
      punch: opts.punch === true || (typeof opts.punch === 'number' && opts.punch > 0 && opts.punch <= 0.4) ? opts.punch : false,
      sfx: opts.sfx === true,
      music: ['auto', 'calma', 'media', 'forte'].includes(opts.music) ? opts.music : false,
      musicLib,
      broll: opts.broll === true,
      brollSrc,
      sfxList: opts.sfx === true ? ensureSfx(path.join(app.getPath('userData'), 'sfx')) : undefined,
      progress: opts.progress === true,
      cta: typeof opts.cta === 'string' ? opts.cta.slice(0, 80) : undefined,
      learned: learn.get(),
      keywordAI: opts.keywordAI !== false,
      layout: opts.layout === 'atras' ? 'atras' : undefined,
      model: opts.model ? capmodels.resolve(opts.model) : undefined,
      matter: matteEngine,
      cards: opts.cards !== false,
      preset: ['9:16', '1:1', '4:5', '16:9'].includes(opts.preset) ? opts.preset : '9:16',
      encoder: opts.gpu ? (process.platform === 'darwin' ? 'h264_videotoolbox' : 'h264_nvenc') : 'libx264',
      signal: exportAbort?.signal,
      onProgress: (p) => !e.sender.isDestroyed() && e.sender.send('shorts:progress', p),
    };
  };
  const askOutDir = async (title) => {
    const r = await dialog.showOpenDialog(win, { title, defaultPath: app.getPath('videos'), properties: ['openDirectory', 'createDirectory'] });
    return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
  };
  ipcMain.handle('shorts:build', async (e, media, clips, opts = {}) => {
    if (!media?.path || !allowed.has(norm(media.path))) throw new Error('Vídeo não autorizado: importa-o no projeto primeiro');
    const outDir = opts.outDir || (await askOutDir('Pasta para os shorts'));
    if (!outDir) return null;
    exportAbort = new AbortController();
    try {
      const out = await shorts.buildShorts(media, clips, path.resolve(String(outDir)), shortsOptions(opts, e));
      // The finished shorts (and covers) may be played in the app (YouTube tab, Shorts panel).
      for (const r of out || []) {
        if (r.file) allow(r.file);
        if (r.cover) allow(r.cover);
      }
      return out;
    } finally {
      exportAbort = null;
    }
  });
  // "Pasta inteira": every video of a folder -> moments -> shorts (electron/batch.cjs).
  const batch = createBatch({ transcribe: (f) => transcribe(f, { language: 'pt' }), findHotclips: (w, o) => shorts.findHotclips(w, o), probe });
  let batchFolder = null;
  ipcMain.handle('batch:scan', async (e, folder, opts = {}) => {
    const dir = folder || (await askOutDir('Pasta com os vídeos longos'));
    if (!dir) return null;
    batchFolder = path.resolve(String(dir));
    aiAbort = new AbortController();
    try {
      const list = await batch.scan(batchFolder, { count: Number(opts.count) || 5, min: Number(opts.min) || 20, max: Number(opts.max) || 60, context: typeof opts.context === 'string' ? opts.context : undefined, signal: aiAbort.signal, onProgress: (p) => !e.sender.isDestroyed() && e.sender.send('batch:progress', p) });
      return { folder: batchFolder, clips: list };
    } finally {
      aiAbort = null;
    }
  });
  ipcMain.handle('batch:build', async (e, items, opts = {}) => {
    if (!batchFolder) throw new Error('Escolhe primeiro a pasta (Pasta inteira)');
    const byVideo = new Map();
    for (const it of Array.isArray(items) ? items : []) {
      const v = path.resolve(String(it.video || ''));
      if (path.dirname(v) !== batchFolder || !fs.existsSync(v)) continue; // only videos of the scanned folder
      if (!byVideo.has(v)) byVideo.set(v, []);
      byVideo.get(v).push(it);
    }
    if (!byVideo.size) throw new Error('Escolhe pelo menos um momento');
    const outRoot = opts.outDir || path.join(batchFolder, 'Shorts Cinemex');
    exportAbort = new AbortController();
    const done = [];
    try {
      for (const [v, list] of byVideo) {
        const media = await batch.mediaFor(batchFolder, v);
        allow(v);
        const out = await shorts.buildShorts(media, list, path.join(outRoot, path.basename(v).replace(/\.[^.]+$/, '')), shortsOptions(opts, e));
        done.push(...out);
      }
      return done;
    } finally {
      exportAbort = null;
    }
  });
  ipcMain.handle('project:save', async (_e, project, file) => {
    let out = file;
    if (!out) {
      const r = await dialog.showSaveDialog(win, { title: 'Guardar projeto', defaultPath: path.join(app.getPath('documents'), `${project.name || 'Projeto'}.ecproj`), filters: [{ name: 'Projeto Cinemex', extensions: ['ecproj'] }] });
      if (r.canceled) return null;
      out = r.filePath;
    }
    const root = collabRoot();
    const toWrite = root ? mapPaths(project, (f) => toShared(f, root)) : project;
    fs.writeFileSync(out, JSON.stringify(toWrite, null, 2), 'utf8');
    try {
      lib().add(out, 'project', { name: project.name || undefined });
    } catch {
      /* convenience only */
    }
    return out;
  });
  ipcMain.handle('project:open', async (_e, given) => {
    let file = null;
    if (given !== undefined && given !== null) {
      // Opened by path (MCP open_project): only existing .ecproj files.
      if (typeof given !== 'string' || !/\.ecproj$/i.test(given) || !fs.existsSync(given)) throw new Error('Projeto .ecproj não encontrado');
      if (fs.statSync(given).size > 50 * 1024 * 1024) throw new Error('Projeto grande demais');
      file = given;
    } else {
      const r = await dialog.showOpenDialog(win, { title: 'Abrir projeto', properties: ['openFile'], filters: [{ name: 'Projeto Cinemex', extensions: ['ecproj'] }] });
      if (r.canceled) return null;
      file = r.filePaths[0];
    }
    const project = mapPaths(JSON.parse(fs.readFileSync(file, 'utf8')), (f) => fromShared(f, collabRoot(), path.sep));
    for (const m of project.media || []) if (m?.path && kindOf(m.path)) allow(m.path);
    // Person mattes of "Pessoa" masks: only files the matte engine made (userData/mattes).
    for (const t of project.tracks || [])
      for (const c of t?.clips || [])
        for (const mk of c?.masks || []) {
          const f = mk?.matte?.file;
          if (typeof f === 'string' && path.dirname(path.resolve(f)).toLowerCase() === path.resolve(matteEngine.dir).toLowerCase() && fs.existsSync(f)) allow(f);
        }
    try {
      lib().add(file, 'project', { name: project.name || undefined });
    } catch {
      /* convenience only */
    }
    return { project, path: file };
  });
  // Biblioteca: made videos and projects. Every listed video is allowed for the player (ec-media).
  ipcMain.handle('library:list', () =>
    lib()
      .list()
      .map((it) => {
        if (it.kind !== 'project') allow(it.path);
        if (it.thumb) allow(it.thumb);
        return it;
      }),
  );
  ipcMain.handle('library:thumb', async (_e, p) => {
    if (typeof p !== 'string' || !lib().has(p)) return null;
    const t = await lib().thumb(p);
    if (t) allow(t);
    return t;
  });
  ipcMain.handle('library:progress', (_e, p, seconds, duration) => typeof p === 'string' && lib().progress(p, seconds, duration));
  ipcMain.handle('library:forget', (_e, p) => typeof p === 'string' && lib().forget(p));
  ipcMain.handle('shell:reveal', (_e, file) => {
    if (typeof file === 'string' && fs.existsSync(file)) shell.showItemInFolder(file);
  });
  ipcMain.handle('mcp:info', () => ({ url: mcpUrl }));
  ipcMain.handle('media:peaks', (_e, file) => (allowed.has(norm(file)) ? peaks(file) : null));
  // Built-in sound effects (synthesised once into the data folder) and freeze-frame stills.
  ipcMain.handle('sfx:list', () => {
    const list = [...ensureSfx(path.join(app.getPath('userData'), 'sfx')), ...listKit(path.join(app.getPath('music'), 'Cinemex', 'SFX', 'sfx-kit')), ...listKit(path.join(app.getPath('music'), 'Cinemex', 'SFX', 'earshot'))];
    list.forEach((x) => allow(x.path));
    return list;
  });
  // Voice command: the recording (webm/opus from MediaRecorder) goes to a temp file for Whisper.
  // Sound page: a few seconds with every effect (as exported), the loudness of the whole mix, and
  // voice-over recordings (kept: they are media of the project).
  ipcMain.handle('sound:preview', async (_e, project, from, len) => {
    const out = await audiomix.previewMix(project, Math.max(0, Number(from) || 0), Math.max(1, Math.min(30, Number(len) || 8)), path.join(app.getPath('userData'), 'som'));
    allow(out);
    return out;
  });
  ipcMain.handle('sound:measure', (_e, project) => audiomix.measureMix(project, path.join(app.getPath('userData'), 'som')));
  // earshot: the whole mix (as exported) judged against professional references, advice in Portuguese.
  ipcMain.handle('sound:earshot', async (_e, project, len) => {
    const dir = path.join(app.getPath('userData'), 'som');
    const wav = await audiomix.previewMix(project, 0, Math.max(1, Math.min(3600, Number(len) || 30)), dir);
    const r = await earshot.critique(wav);
    try {
      const t = await askJson(earshot.translatePrompt(r), { model: 'haiku' });
      if (Array.isArray(t?.actions) && t.actions.length === r.actions.length) r.actions = r.actions.map((a, i) => ({ ...a, text: String(t.actions[i] || a.text) }));
      if (Array.isArray(t?.tips) && t.tips.length === r.tips.length) r.tips = t.tips.map(String);
      if (t?.labels && typeof t.labels === 'object') r.metrics = r.metrics.map((m) => ({ ...m, label: String(t.labels[m.metric] || m.label) }));
    } catch {
      /* advice stays in English */
    }
    return r;
  });
  ipcMain.handle('sound:earshot-ok', () => Boolean(earshot.findEarshot()));
  ipcMain.handle('sound:record', (_e, bytes) => {
    if (!(bytes instanceof Uint8Array) && !(bytes instanceof ArrayBuffer)) throw new Error('Gravação inválida');
    const buf = Buffer.from(bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes);
    if (buf.length < 200 || buf.length > 300 * 1024 * 1024) throw new Error('Gravação vazia ou longa demais');
    const dir = path.join(app.getPath('userData'), 'gravacoes');
    fs.mkdirSync(dir, { recursive: true });
    const out = path.join(dir, `voz-${new Date().toISOString().replace(/[:.]/g, '-')}.webm`);
    fs.writeFileSync(out, buf);
    allow(out);
    return out;
  });
  ipcMain.handle('voice:save', (_e, bytes) => {
    if (!(bytes instanceof Uint8Array) && !(bytes instanceof ArrayBuffer)) throw new Error('Gravação inválida');
    const buf = Buffer.from(bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes);
    if (buf.length < 200 || buf.length > 20 * 1024 * 1024) throw new Error('Gravação vazia ou longa demais');
    const dir = path.join(app.getPath('userData'), 'voice');
    fs.mkdirSync(dir, { recursive: true });
    // Only the last few recordings are kept.
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.webm')).sort().slice(0, -4)) fs.rmSync(path.join(dir, f), { force: true });
    const out = path.join(dir, `cmd-${Date.now()}.webm`);
    fs.writeFileSync(out, buf);
    allow(out);
    return out;
  });
  ipcMain.handle('media:freeze', async (_e, file, time) => {
    if (!allowed.has(norm(file))) throw new Error('Media não importada');
    const out = await freezeFrame(file, Number(time) || 0, path.join(app.getPath('userData'), 'frames'));
    allow(out);
    return out;
  });
  ipcMain.handle('capcut:list', () => listDrafts());
  ipcMain.handle('capcut:import', async (_e, file) => {
    let target = typeof file === 'string' && file ? file : null;
    if (!target) {
      const r = await dialog.showOpenDialog(win, {
        title: 'Importar projeto do CapCut (draft_content.json)',
        defaultPath: fs.existsSync(DRAFTS) ? DRAFTS : app.getPath('documents'),
        properties: ['openFile'],
        filters: [{ name: 'Projeto CapCut', extensions: ['json'] }],
      });
      if (r.canceled) return null;
      target = r.filePaths[0];
    }
    if (fs.statSync(target).isDirectory()) target = path.join(target, 'draft_content.json');
    if (!fs.existsSync(target)) throw new Error('Não encontrei o draft_content.json');
    const res = await convertDraft(target, async (p) => {
      const m = await importFile(p);
      allow(p);
      return m;
    });
    return res;
  });
  ipcMain.handle('text:save', async (_e, name, content, ext) => {
    const e = ['srt', 'txt', 'md', 'json'].includes(ext) ? ext : 'txt';
    const r = await dialog.showSaveDialog(win, { title: 'Guardar', defaultPath: path.join(app.getPath('documents'), `${String(name || 'legendas').replace(/[\\/:*?"<>|]/g, '')}.${e}`), filters: [{ name: e.toUpperCase(), extensions: [e] }] });
    if (r.canceled) return null;
    fs.writeFileSync(r.filePath, String(content), 'utf8');
    return r.filePath;
  });
  ipcMain.handle('text:open', async (_e, ext) => {
    const e = ['srt', 'txt'].includes(ext) ? ext : 'txt';
    const r = await dialog.showOpenDialog(win, { title: 'Abrir', properties: ['openFile'], filters: [{ name: e.toUpperCase(), extensions: [e] }] });
    if (r.canceled) return null;
    const st = fs.statSync(r.filePaths[0]);
    if (st.size > 5 * 1024 * 1024) throw new Error('Ficheiro grande demais');
    return { path: r.filePaths[0], content: fs.readFileSync(r.filePaths[0], 'utf8') };
  });
  ipcMain.handle('srt:write', (_e, file, content) => {
    if (typeof file !== 'string' || !/\.srt$/i.test(file) || !path.isAbsolute(file)) throw new Error('Indica um caminho completo terminado em .srt');
    fs.writeFileSync(file, String(content), 'utf8');
    return file;
  });
  ipcMain.handle('srt:read', (_e, file) => {
    if (typeof file !== 'string' || !/\.srt$/i.test(file) || !fs.existsSync(file)) throw new Error('Ficheiro .srt não encontrado');
    if (fs.statSync(file).size > 5 * 1024 * 1024) throw new Error('Ficheiro grande demais');
    return fs.readFileSync(file, 'utf8');
  });
  // Brand kits per client (electron/brands.cjs).
  const brands = createBrandStore(path.join(app.getPath('userData'), 'brand-kits.json'));
  const allowKits = (kits) => {
    for (const k of Object.values(kits)) if (k.logo && fs.existsSync(k.logo)) allow(k.logo);
    return kits;
  };
  ipcMain.handle('brands:list', () => allowKits(brands.list()));
  ipcMain.handle('brands:save', (_e, id, kit) => {
    const r = brands.save(id ?? null, kit);
    if (r.kit.logo && fs.existsSync(r.kit.logo)) allow(r.kit.logo);
    return r;
  });
  ipcMain.handle('brands:delete', (_e, id) => brands.delete(String(id)));
  ipcMain.handle('brands:pick-logo', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Logótipo da marca', properties: ['openFile'], filters: [{ name: 'Imagem', extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    allow(r.filePaths[0]);
    return r.filePaths[0];
  });
  // Image tools (ArtCraft ideas): background, edit by text, relight, cover, animate.
  let imgAbort = null;
  ipcMain.handle('image:tool', async (_e, op, input, opts = {}) => {
    if (!['fundo', 'editar', 'luz', 'capa', 'animar'].includes(op)) throw new Error('Ferramenta desconhecida');
    if (!input || !allowed.has(norm(input))) throw new Error('Imagem não autorizada: importa-a primeiro');
    imgAbort?.abort();
    const ac = new AbortController();
    imgAbort = ac;
    try {
      const r = await imagetools.runTool(op, input, path.join(app.getPath('pictures'), 'Cinemex'), opts, { signal: ac.signal });
      const imp = await importPaths([r.file]);
      return { ...r, media: imp.media[0] ?? null };
    } finally {
      if (imgAbort === ac) imgAbort = null;
    }
  });
  ipcMain.handle('image:cancel', () => imgAbort?.abort());
  // The viewer's frame as a PNG (source for the image tools).
  ipcMain.handle('image:save-frame', async (_e, dataUrl) => {
    const m = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
    if (!m || m[2].length > 40_000_000) throw new Error('Frame inválido');
    const dir = path.join(app.getPath('pictures'), 'Cinemex');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `frame-${Date.now()}.${m[1] === 'png' ? 'png' : 'jpg'}`);
    fs.writeFileSync(file, Buffer.from(m[2], 'base64'));
    const imp = await importPaths([file]);
    return imp.media[0] ?? null;
  });
  ipcMain.handle('lut:pick', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Escolher LUT', properties: ['openFile'], filters: [{ name: 'LUT 3D', extensions: ['cube'] }] });
    return r.canceled ? null : r.filePaths[0];
  });
  // Claude chat panel: narrow handlers, the renderer never sees the CLI, its args or the token.
  // G1 talks to one of three engines; every event says which one it came from.
  const aiSend = (who) => (ev) => win && !win.isDestroyed() && win.webContents.send('claude:event', { ...ev, who });
  chat = createClaudeChat({
    userData: app.getPath('userData'),
    getMcp: () => (mcpUrl ? { url: mcpUrl, token: mcpToken } : null),
    send: aiSend('claude'),
  });
  // GPT (Codex CLI) and Gemini (OmniRoute) in the same panel, with the same editor tools.
  const chats = (aiChats = {
    claude: chat,
    gpt: createGptChat({ userData: app.getPath('userData'), getMcp: () => (mcpUrl ? { url: mcpUrl, token: mcpToken } : null), send: aiSend('gpt') }),
    gemini: createGeminiChat({ userData: app.getPath('userData'), callTool: (name, args) => callEditor(name, args), send: aiSend('gemini') }),
  });
  // G1's editing team (electron/team.cjs).
  team = createTeam({
    userData: app.getPath('userData'),
    getMcp: () => (mcpUrl ? { url: mcpUrl, token: mcpToken } : null),
    send: (ev) => win && !win.isDestroyed() && win.webContents.send('team:event', ev),
  });
  ipcMain.handle('team:run', (_e, id, task) => team.run(String(id), String(task || '')));
  ipcMain.handle('team:stop', () => team.stop());
  const pick = (who) => chats[who] || chat;
  ipcMain.handle('claude:status', (_e, who) => pick(who).status());
  ipcMain.handle('claude:send', (_e, projectKey, text, who) => pick(who).sendMessage(typeof projectKey === 'string' ? projectKey : '', typeof text === 'string' ? text : ''));
  // G1's ear (electron/ear.cjs): speech to text on this PC, open only while the microphone is on.
  ipcMain.handle('g1:ear', (_e, on) => (on ? ear.warm() : ear.stop()));
  ipcMain.handle('g1:hear', (_e, bytes, mode) => ear.hear(bytes, mode));
  ipcMain.handle('claude:cancel', (_e, who) => pick(who).cancel());
  ipcMain.handle('claude:reset', (_e, projectKey, who) => pick(who).reset(typeof projectKey === 'string' ? projectKey : ''));
  ipcMain.handle('app:paths', () => ({ videos: app.getPath('videos'), documents: app.getPath('documents') }));
  collabHandlers();
}

const ICON = path.join(ROOT, 'build', 'icon.ico');
const SPLASH_MS = 2950; // matches the fade-out at the end of electron/splash/splash.html

/** Animated logo shown while the editor loads. Skipped in test mode. Resolves when it may close. */
function showSplash() {
  if (process.env.ELITE_HIDDEN) return null;
  // Big enough for the logo at full size plus the "open out" zoom; transparent and shadowless,
  // so only the logo shows on the desktop.
  const splash = new BrowserWindow({
    width: 760,
    height: 760,
    frame: false,
    transparent: true,
    hasShadow: false,
    focusable: false,
    backgroundColor: '#00000000',
    resizable: false,
    movable: true,
    alwaysOnTop: true,
    skipTaskbar: false,
    center: true,
    show: false,
    icon: ICON,
    title: 'Cinemex',
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  splash.once('ready-to-show', () => splash.show());
  splash.loadFile(path.join(__dirname, 'splash', 'splash.html'));
  const minTime = new Promise((r) => setTimeout(r, SPLASH_MS));
  return { splash, minTime };
}

function createWindow() {
  const intro = showSplash();
  win = new BrowserWindow({
    width: 1600,
    height: 960,
    minWidth: 1100,
    minHeight: 680,
    title: 'Cinemex',
    icon: ICON,
    show: !intro,
    // Test mode: a real, painting window placed off-screen (hidden windows stop repainting).
    ...(process.env.ELITE_HIDDEN ? { x: -5000, y: 0, skipTaskbar: true, focusable: false } : {}),
    backgroundColor: '#08080a',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#000000', symbolColor: '#a8a8b3', height: 44 },
    ...(process.platform === 'win32' ? { backgroundMaterial: 'mica' } : {}),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: !process.env.ELITE_HIDDEN },
  });
  nativeTheme.themeSource = 'dark';
  // Microphone (voice commands) only for the app's own page and only audio; everything else as before.
  win.webContents.session.setPermissionRequestHandler((wc, perm, cb, details) => {
    if (perm !== 'media') return cb(true);
    const audioOnly = Array.isArray(details?.mediaTypes) && details.mediaTypes.length > 0 && details.mediaTypes.every((t) => t === 'audio');
    cb(Boolean(win && wc === win.webContents && audioOnly));
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('http://localhost:5199')) e.preventDefault();
  });
  if (process.env.ELITE_DEV) win.loadURL('http://localhost:5199');
  else win.loadFile(path.join(ROOT, 'dist', 'index.html'));
  win.on('closed', () => (win = null));
  if (intro) {
    const ready = new Promise((r) => win.once('ready-to-show', r));
    const fallback = new Promise((r) => setTimeout(r, 12000)); // never leave the user stuck on the splash
    Promise.race([Promise.all([ready, intro.minTime]), fallback]).then(() => {
      if (win) {
        win.show();
        win.focus();
      }
      if (!intro.splash.isDestroyed()) intro.splash.close();
    });
  }
  // Test hook: with ELITE_SHOT=<file.png>, creating <file.png>.req saves a screenshot (works hidden).
  if (process.env.ELITE_SHOT) {
    const shot = process.env.ELITE_SHOT;
    setInterval(async () => {
      if (!win || !fs.existsSync(shot + '.req')) return;
      fs.rmSync(shot + '.req', { force: true });
      fs.writeFileSync(shot, (await win.webContents.capturePage()).toPNG());
    }, 400);
  }
}

app.on('second-instance', (_e, argv) => {
  // A cinemex:// invite opened while the app runs (Windows passes it on the command line).
  const link = (argv || []).find((a) => typeof a === 'string' && a.startsWith('cinemex://'));
  if (link) void openInvite(link, { ask: true });
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.on('will-quit', () => {
  ear.stop();
  cardsEngine?.close();
  proxies?.cancel();
  collabClient?.stop();
  team?.cleanup();
  chat?.cleanup();
  aiChats?.gpt?.cleanup();
  aiChats?.gemini?.cleanup();
  openMontage?.cleanup();
});

if (process.platform === 'win32') app.setAppUserModelId('com.eliteagency.cinemex');

// ------------------------------------------------------------------ Ligação (live link)
let collabStore = null;
let collabClient = null;

const collabRoot = () => (collabStore ? collab.sharedRoot(collabStore.read()) : null);
const sendUi = (channel, payload) => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
};

/** Messages the editor may send to the other computers, and the fields each may carry. */
const OUT_KINDS = new Set(['hello', 'presence', 'op', 'snapshot', 'want', 'stop']);

// Invite links: https://<relay>/l#<code> or cinemex://ligar?r=<relay>#<code>. A link the browser
// hands over (not pasted by the user) asks first, because it points the app at someone's relay.
let pendingInvite = (process.argv || []).find((a) => typeof a === 'string' && a.startsWith('cinemex://')) || null;
app.on('open-url', (e, url) => {
  e.preventDefault();
  if (collabStore) void openInvite(url, { ask: true });
  else pendingInvite = url;
});

async function openInvite(link, { ask = false } = {}) {
  try {
    const { relayUrl, code } = collab.parseInvite(link);
    if (ask) {
      const r = await dialog.showMessageBox(win ?? undefined, {
        type: 'question',
        buttons: ['Ligar', 'Cancelar'],
        defaultId: 0,
        cancelId: 1,
        title: 'Convite do Cinemex',
        message: 'Ligar ao Cinemex de quem te mandou este convite?',
        detail: `Servidor: ${new URL(relayUrl).host}
Só aceites convites de pessoas que conheces: elas passam a ver o projeto que partilhares.`,
      });
      if (r.response !== 0) return false;
    }
    collabStore.write({ relayUrl, autoConnect: true });
    collabStore.setCode(code);
    collabClient.start(relayUrl, code);
    sendUi('collab:open', true);
    return true;
  } catch (err) {
    if (ask) dialog.showErrorBox('Convite do Cinemex', String(err.message || err));
    else throw err;
    return false;
  }
}

function collabHandlers() {
  collabStore = collab.createStore(app.getPath('userData'));
  collabClient = collab.createClient({
    onStatus: (s) => sendUi('collab:status', s),
    onMessage: (msg) => {
      // Files in the shared folder become this computer's own paths, and may be streamed.
      let m = msg;
      if (m.kind === 'op' || m.kind === 'snapshot') {
        const root = collabRoot();
        m = mapPaths(m, (f) => fromShared(f, root, path.sep));
        const list = m.kind === 'op' ? m.op?.media?.up || [] : m.project?.media || [];
        for (const x of list) if (typeof x?.path === 'string' && kindOf(x.path)) allow(x.path);
        if (m.kind === 'snapshot' && m.project) m = { ...m, project: { ...m.project, media: m.project.media || [] } };
      }
      sendUi('collab:message', m);
    },
  });

  const view = async () => {
    const cfg = collabStore.read();
    return {
      config: cfg,
      hasCode: Boolean(collabStore.code()),
      sharedRoot: collabRoot(),
      googleDrive: collab.findGoogleDrive(),
      os: process.platform === 'darwin' ? 'Mac' : process.platform === 'win32' ? 'Windows' : 'Linux',
      defaultName: os.userInfo().username || os.hostname(),
      status: collabClient.status(),
    };
  };
  const connect = () => {
    const cfg = collabStore.read();
    const code = collabStore.code();
    if (!code) throw new Error('Falta o código de ligação');
    if (!cfg.relayUrl) throw new Error('Falta o endereço do servidor de ligação');
    collabClient.start(cfg.relayUrl, code);
  };

  ipcMain.handle('collab:get', view);
  ipcMain.handle('collab:set', async (_e, patch = {}) => {
    const next = {};
    if (typeof patch.name === 'string') next.name = patch.name.trim().slice(0, 40);
    if (typeof patch.relayUrl === 'string') {
      const u = patch.relayUrl.trim().replace(/\/+$/, '');
      if (u) collab.relaySocketUrl(u, '0'.repeat(64)); // throws when it is not https
      next.relayUrl = u;
    }
    if (typeof patch.autoConnect === 'boolean') next.autoConnect = patch.autoConnect;
    if (patch.sharedRoot === null) next.sharedRoot = null;
    collabStore.write(next);
    return view();
  });
  ipcMain.handle('collab:pick-folder', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Pasta partilhada (Google Drive)', properties: ['openDirectory', 'createDirectory'], defaultPath: collabRoot() || collab.findGoogleDrive() || app.getPath('documents') });
    if (r.canceled || !r.filePaths[0]) return view();
    collabStore.write({ sharedRoot: r.filePaths[0] });
    return view();
  });
  ipcMain.handle('collab:make-folder', async () => {
    const root = collabRoot();
    if (!root) throw new Error('O Google Drive para computador não está instalado (ou escolhe uma pasta)');
    fs.mkdirSync(root, { recursive: true });
    shell.openPath(root);
    return view();
  });
  ipcMain.handle('collab:new-code', async () => {
    const code = collab.newCode();
    collabStore.setCode(code);
    return code;
  });
  ipcMain.handle('collab:get-code', () => collabStore.code());
  // The link to send: creates the code the first time.
  ipcMain.handle('collab:invite', async () => {
    const cfg = collabStore.read();
    if (!cfg.relayUrl) throw new Error('O servidor de ligação ainda não está configurado');
    let code = collabStore.code();
    if (!code) {
      code = collab.newCode();
      collabStore.setCode(code);
    }
    if (collabClient.status().state === 'off') collabClient.start(cfg.relayUrl, code);
    return collab.inviteLink(cfg.relayUrl, code);
  });
  // A link pasted in the panel by the user.
  ipcMain.handle('collab:use-link', async (_e, link) => {
    await openInvite(String(link || ''), { ask: false });
    return view();
  });
  ipcMain.handle('collab:set-code', async (_e, code) => {
    collabStore.setCode(typeof code === 'string' ? code.trim() : null);
    return view();
  });
  ipcMain.handle('collab:connect', async () => {
    connect();
    collabStore.write({ autoConnect: true });
    return view();
  });
  ipcMain.handle('collab:disconnect', async () => {
    collabClient.stop();
    collabStore.write({ autoConnect: false });
    return view();
  });
  ipcMain.handle('collab:send', (_e, msg) => {
    if (!msg || typeof msg !== 'object' || !OUT_KINDS.has(msg.kind)) return false;
    const root = collabRoot();
    const out = msg.kind === 'op' || msg.kind === 'snapshot' ? mapPaths(msg, (f) => toShared(f, root)) : msg;
    return collabClient.send(out);
  });
  ipcMain.handle('update:info', (_e, opts) => updater.info({ fetch: opts?.fetch !== false }));
  ipcMain.handle('update:apply', async () => {
    const r = await updater.apply({ onStep: (step) => sendUi('update:step', step) });
    return r;
  });
  ipcMain.handle('app:relaunch', () => {
    app.relaunch();
    app.exit(0);
  });

  if (!process.env.ELITE_HIDDEN) {
    // Links cinemex://… open this app (Windows: this Electron with the app folder).
    try {
      if (process.defaultApp) app.setAsDefaultProtocolClient('cinemex', process.execPath, [path.resolve(ROOT)]);
      else app.setAsDefaultProtocolClient('cinemex');
    } catch (err) {
      console.error('cinemex:// não ficou registado:', err.message);
    }
  }
  if (pendingInvite) {
    const link = pendingInvite;
    pendingInvite = null;
    setTimeout(() => void openInvite(link, { ask: true }), 1500);
  }

  const cfg = collabStore.read();
  if (cfg.autoConnect && cfg.relayUrl && collabStore.code() && !process.env.ELITE_HIDDEN) {
    try {
      connect();
    } catch (err) {
      console.error('Ligação não arrancou:', err.message);
    }
  }
}

app.whenReady().then(async () => {
  protocol.handle('ec-media', mediaResponse);
  handlers();
  createWindow();
  try {
    await startMcp();
  } catch (e) {
    console.error('MCP não arrancou:', e.message);
  }
});
app.on('window-all-closed', () => {
  team?.cleanup();
  chat?.cleanup();
  mcp?.close();
  app.quit();
});
