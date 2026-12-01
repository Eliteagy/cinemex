// Motion page renderer: turns a motion (template + props) into a video file with Remotion.
// Overlays (no background) -> WebM VP9 with alpha (the viewer plays it, render.cjs decodes it with
// libvpx-vp9 to keep the alpha). Scenes with a background -> MP4 H.264. Files are cached by a hash of
// everything that changes the picture, so the same motion is never rendered twice.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { execFile, spawn } = require('node:child_process');
const os = require('node:os');
const { FFMPEG } = require('./bin.cjs');

const ROOT = path.join(__dirname, '..', 'motion');

/** The raea engine (shinyobjectz/raea, installed in ~/.raea by its own installer), or null. */
function findRaea() {
  const f = path.join(os.homedir(), '.raea', 'bin', process.platform === 'win32' ? 'raea.exe' : 'raea');
  return fs.existsSync(f) ? f : null;
}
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
  if (JSON.stringify(props).length > 120000) throw new Error('Propriedades demasiado grandes.');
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
  async function render(raw, { onProgress, signal, engine = 'remotion' } = {}) {
    const m = clean(raw);
    const alpha = !m.props.bg;
    const key = crypto.createHash('sha1').update(sourceHash()).update(JSON.stringify(m)).digest('hex').slice(0, 16);
    fs.mkdirSync(outDir, { recursive: true });
    const file = path.join(outDir, `${m.tpl}-${key}.${alpha ? 'webm' : 'mp4'}`);
    if (fs.existsSync(file) && fs.statSync(file).size > 0) return { file, cached: true, alpha, engine: 'cache' };
    // raea (GPU, no browser) when chosen and installed; any failure falls back to Remotion.
    // Motions written as code stay on Remotion (they are compiled in the page with sucrase).
    // raea draws with the PC's installed fonts only: motions using the shipped fonts stay on Remotion.
    const shipped = Boolean(m.props.warp || m.props.quad) || ['neon', 'retro', 'anel3d'].includes(m.tpl) || ['Neonderthaw', 'Monoton', 'Kanit', 'Great Vibes'].includes(String(m.props.font || ''));
    if (engine === 'raea' && m.tpl !== 'custom' && !shipped && findRaea()) {
      try {
        await renderRaea(m, file, alpha, { onProgress, signal });
        return { file, cached: false, alpha, engine: 'raea' };
      } catch (e) {
        onProgress?.({ stage: 'render', progress: 0, note: `raea falhou (${String(e?.message || e).slice(0, 120)}); a usar o Remotion` });
      }
    }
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
    return { file, cached: false, alpha, engine: 'remotion' };
  }

  /**
   * raea renders Remotion-style compositions on the GPU (its API mirrors Remotion's). The templates
   * are copied with their 'remotion' imports pointed at 'raea', an entry registers the one motion with
   * its props baked in, raea draws transparent PNG frames (or an MP4), ffmpeg makes the WebM with alpha.
   */
  async function renderRaea(m, file, alpha, { onProgress, signal } = {}) {
    const bin = findRaea();
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cmx-raea-'));
    try {
      for (const f of ['kit.tsx', 'templates.tsx']) {
        let src = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/from 'remotion'/g, "from 'raea'");
        if (f === 'templates.tsx') src = src.replace(/^import \{ CUSTOM_EXAMPLE, CustomMotion \} from '\.\/custom';$/m, "const CUSTOM_EXAMPLE = ''; const CustomMotion = () => null;");
        fs.writeFileSync(path.join(work, f), src);
      }
      // view.tsx without the Remotion-only font loader (delayRender, staticFile): raea uses the PC's fonts.
      fs.writeFileSync(
        path.join(work, 'view.tsx'),
        "import { AbsoluteFill } from 'raea';\nimport { templateById } from './templates';\nexport function MotionView({ tpl, props }: { tpl: string; props: Record<string, unknown> }) {\n  const t = templateById(tpl);\n  if (!t) return <AbsoluteFill />;\n  const C = t.component;\n  return <C {...t.defaults} {...props} />;\n}\n",
      );
      const frames = Math.max(1, Math.round(m.dur * m.fps));
      fs.writeFileSync(
        path.join(work, 'entry.tsx'),
        `import { Composition, registerRoot } from 'raea';
import { MotionView } from './view';
const P = ${JSON.stringify({ tpl: m.tpl, props: m.props })};
const C = () => <MotionView tpl={P.tpl} props={P.props} />;
registerRoot(() => <Composition id="motion" component={C} width={${m.w}} height={${m.h}} fps={${m.fps}} durationInFrames={${frames}} />);
`,
      );
      const run = (args) =>
        new Promise((res, rej) => {
          const p = spawn(bin, args, { cwd: work, windowsHide: true });
          let err = '';
          p.stderr.on('data', (d) => (err = (err + String(d)).slice(-2000)));
          p.stdout.on('data', (d) => {
            const mm = String(d).match(/(\d+)\s*\/\s*(\d+)/);
            if (mm) onProgress?.({ stage: 'render', progress: Math.min(1, Number(mm[1]) / Number(mm[2])) });
          });
          signal?.addEventListener('abort', () => p.kill());
          p.on('error', rej);
          p.on('close', (code) => (code === 0 ? res() : rej(new Error(err.trim().split('\n').pop() || `raea saiu com ${code}`))));
        });
      if (!alpha) {
        await run(['render', 'entry.tsx', '--composition', 'motion', '--quality', 'master', '-o', file]);
        return;
      }
      fs.mkdirSync(path.join(work, 'frames'));
      await run(['render', 'entry.tsx', '--composition', 'motion', '--alpha', '-o', 'frames']);
      await new Promise((res, rej) =>
        execFile(FFMPEG, ['-v', 'error', '-y', '-framerate', String(m.fps), '-i', path.join(work, 'frames', 'frame-%05d.png'), '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuva420p', '-crf', '20', '-b:v', '0', '-auto-alt-ref', '0', file], { windowsHide: true, timeout: 600_000 }, (e) => (e ? rej(e) : res())),
      );
    } finally {
      fs.rmSync(work, { recursive: true, force: true });
    }
  }

  return { render, ensureBundle, outDir };
}

module.exports = { createMotion, clean, sourceHash, findRaea };
