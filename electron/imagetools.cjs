// "Imagem" tools (ideas from ArtCraft, storytold/artcraft, Apache 2.0 / MIT):
//   fundo   remove the background (subject kept, transparent PNG)
//   editar  edit an image by text ("tira o carro da frente da casa")
//   luz     relight (golden hour, night with lights...)
//   capa    make a cover / thumbnail from a photo, a title and the brand kit
//   animar  a photo becomes a short video with camera movement (local, no AI)
// The AI edits use GPT Image through the Codex CLI (the Gui's ChatGPT login, no extra cost), in an
// empty read-only working folder; the result is the newest picture Codex writes to
// ~/.codex/generated_images. The background removal asks for a flat #00FF00 backdrop and keys it out
// with ffmpeg, so the PNG has a real alpha channel.
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { FFMPEG, FFPROBE } = require('./bin.cjs');
const { findCodex } = require('./ai-providers.cjs');

const LIGHTS = {
  dourada: 'golden hour: low warm sun from the side, long soft shadows, warm highlights',
  tarde: 'late afternoon: soft warm daylight, gentle contrast',
  noite: 'blue hour / night: deep blue sky, warm interior and exterior lights switched on, glowing windows',
  sol: 'bright sunny day: clear blue sky, crisp natural sunlight',
  estudio: 'professional studio light: soft key light, clean fill, subtle rim light',
  interior: 'bright airy interior: soft daylight through the windows, balanced exposure, no dark corners',
};
const ANIMS = ['aproximar', 'afastar', 'esquerda', 'direita', 'subir'];

const imagesRoot = () => path.join(os.homedir(), '.codex', 'generated_images');
function newestImage(since) {
  const root = imagesRoot();
  let best = null;
  if (!fs.existsSync(root)) return null;
  for (const d of fs.readdirSync(root)) {
    const dir = path.join(root, d);
    let files = [];
    try {
      files = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const f of files) {
      if (!/\.(png|jpe?g|webp)$/i.test(f)) continue;
      const p = path.join(dir, f);
      const t = fs.statSync(p).mtimeMs;
      if (t >= since && (!best || t > best.t)) best = { p, t };
    }
  }
  return best?.p ?? null;
}

/** One GPT Image edit through Codex: the input picture is attached, the prompt goes on stdin. */
function codexImage(input, prompt, { signal, timeoutMs = 360_000 } = {}) {
  const bin = findCodex();
  if (!bin) return Promise.reject(new Error('As ferramentas de imagem usam o Codex CLI (npm i -g @openai/codex e codex login).'));
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cmx-img-'));
  const since = Date.now() - 1000;
  return new Promise((resolve, reject) => {
    const args = ['exec', '--skip-git-repo-check', '-s', 'read-only', ...(input ? ['-i', input] : []), '-'];
    const p = spawn(bin, args, { cwd: work, windowsHide: true });
    let err = '';
    const timer = setTimeout(() => p.kill(), timeoutMs);
    const abort = () => p.kill();
    signal?.addEventListener('abort', abort);
    p.stderr.on('data', (d) => (err = (err + String(d)).slice(-1500)));
    p.stdout.on('data', () => {});
    p.on('error', reject);
    p.on('close', () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      fs.rmSync(work, { recursive: true, force: true });
      if (signal?.aborted) return reject(new Error('Cancelado'));
      const img = newestImage(since);
      if (!img) return reject(new Error(`O ChatGPT não devolveu imagem (${String(err).trim().split('\n').pop() || 'sem resposta'})`));
      resolve(img);
    });
    p.stdin.end(`Use your image generation tool. ${prompt}\nReply only with "feito" when the image is generated.`);
  });
}

const ff = (args) => new Promise((res, rej) => execFile(FFMPEG, ['-v', 'error', '-y', ...args], { windowsHide: true, timeout: 300_000 }, (e, _o, se) => (e ? rej(new Error(String(se || e.message).slice(-300))) : res())));
const probeSize = (file) =>
  new Promise((res) =>
    execFile(FFPROBE, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file], { windowsHide: true }, (e, out) => {
      const [w, h] = String(out || '').trim().split(',').map(Number);
      res(e || !w ? null : { w, h });
    }),
  );

function promptFor(op, o) {
  const keep = 'Keep the same framing, size, perspective, people and objects; photorealistic; no added text, logos or watermarks.';
  if (op === 'fundo') return `Edit the attached image: keep the main subject exactly as it is (same shape, details and colours) and replace the whole background with one flat pure green colour #00FF00. No shadow, no gradient, no green spill on the subject, nothing else in the background.`;
  if (op === 'editar') {
    const t = String(o.text || '').trim().slice(0, 600);
    if (!t) throw new Error('Escreve o que queres mudar na imagem.');
    return `Edit the attached image: ${t}. Change only that. ${keep}`;
  }
  if (op === 'luz') return `Relight the attached image to ${LIGHTS[o.light] || LIGHTS.dourada}. Only the light, shadows, sky and colour change. ${keep}`;
  if (op === 'capa') {
    const title = String(o.title || '').trim().slice(0, 80);
    if (!title) throw new Error('Escreve o título da capa.');
    const b = o.brand || {};
    const ratio = o.ratio === '16:9' ? '16:9 horizontal (YouTube thumbnail)' : '9:16 vertical (Reels / TikTok cover)';
    return `Create a ${ratio} social media cover using the attached photo as the main image (keep the real place and people, do not invent new ones). Add the title "${title}" exactly as written, in Portuguese, large bold ${b.font || 'Montserrat'}-style sans-serif type, ${b.text || '#FFFFFF'} text with ${b.primary || '#D4AF37'} accents, high contrast and readable on a phone, placed where it does not cover faces. No other text.`;
  }
  throw new Error('Ferramenta desconhecida');
}

/**
 * Runs one tool on a picture. Returns { file, kind: 'image' | 'video' }.
 * o: { text, light, title, ratio, brand, anim, seconds, w, h }
 */
async function runTool(op, input, outDir, o = {}, { signal } = {}) {
  if (!input || !fs.existsSync(input)) throw new Error('Escolhe uma imagem primeiro.');
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const base = path.join(outDir, `${path.basename(input).replace(/\.[^.]+$/, '').slice(0, 40)}-${op}-${stamp}`);
  if (op === 'animar') {
    const size = (await probeSize(input)) || { w: 1920, h: 1080 };
    const W = Math.round((Number(o.w) || 1080) / 2) * 2;
    const H = Math.round((Number(o.h) || 1920) / 2) * 2;
    const secs = Math.max(2, Math.min(15, Number(o.seconds) || 5));
    const fps = 30;
    const n = Math.round(secs * fps);
    const anim = ANIMS.includes(o.anim) ? o.anim : 'aproximar';
    // Smooth (eased) camera move over a 2x upscaled picture covering the output frame.
    const e = `(0.5-0.5*cos(PI*on/${n}))`;
    const zoom = anim === 'aproximar' ? `1+0.18*${e}` : anim === 'afastar' ? `1.18-0.18*${e}` : '1.12';
    const x = anim === 'esquerda' ? `(iw-iw/zoom)*(1-${e})` : anim === 'direita' ? `(iw-iw/zoom)*${e}` : 'iw/2-(iw/zoom/2)';
    const y = anim === 'subir' ? `(ih-ih/zoom)*(1-${e})` : 'ih/2-(ih/zoom/2)';
    const cover = `scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2}`;
    const file = `${base}.mp4`;
    await ff(['-loop', '1', '-i', input, '-vf', `${cover},zoompan=z='${zoom}':x='${x}':y='${y}':d=${n}:s=${W}x${H}:fps=${fps},format=yuv420p`, '-frames:v', String(n), '-c:v', 'libx264', '-crf', '17', '-preset', 'medium', '-movflags', '+faststart', file]);
    void size;
    return { file, kind: 'video' };
  }
  const prompt = promptFor(op, o);
  const img = await codexImage(input, prompt, { signal });
  if (op === 'fundo') {
    const file = `${base}.png`;
    await ff(['-i', img, '-vf', 'colorkey=0x00FF00:0.32:0.08,despill=type=green,format=rgba', '-frames:v', '1', file]);
    return { file, kind: 'image' };
  }
  const file = `${base}${path.extname(img).toLowerCase() || '.png'}`;
  fs.copyFileSync(img, file);
  return { file, kind: 'image' };
}

module.exports = { runTool, promptFor, LIGHTS, ANIMS, newestImage };
