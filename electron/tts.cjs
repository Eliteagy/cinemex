// Voice generator ("Gerador de voz"): text -> speech file for the timeline.
// Engines:
//   edge        Microsoft Edge's online voices through the edge-tts Python package (free, no key).
//               PT-PT Duarte / Raquel, PT-BR, English and Spanish voices.
//   elevenlabs  ElevenLabs (better voices, voice clones); key in ELEVENLABS_API_KEY (dub.cjs).
//   piper       Piper (rhasspy, MIT) neural voices on this PC, offline and free: PT-PT "tugão".
//               The model (~63 MB) is downloaded once from Hugging Face and checked by SHA-256.
// Files go to userData/voices/<sha1 of the request>.mp3, so the same text and voice is made once.
// The text is passed in a file (never on the command line) and every option is checked here.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { PYTHON, FFMPEG } = require('./bin.cjs');
const dubber = require('./dub.cjs');

const EDGE_VOICES = [
  { id: 'pt-PT-DuarteNeural', name: 'Duarte (PT-PT, homem)', lang: 'pt-PT' },
  { id: 'pt-PT-RaquelNeural', name: 'Raquel (PT-PT, mulher)', lang: 'pt-PT' },
  { id: 'pt-BR-AntonioNeural', name: 'António (PT-BR, homem)', lang: 'pt-BR' },
  { id: 'pt-BR-FranciscaNeural', name: 'Francisca (PT-BR, mulher)', lang: 'pt-BR' },
  { id: 'pt-BR-ThalitaMultilingualNeural', name: 'Thalita (PT-BR, mulher, multilingue)', lang: 'pt-BR' },
  { id: 'en-US-AndrewMultilingualNeural', name: 'Andrew (inglês, homem)', lang: 'en-US' },
  { id: 'en-US-AvaMultilingualNeural', name: 'Ava (inglês, mulher)', lang: 'en-US' },
  { id: 'en-US-BrianMultilingualNeural', name: 'Brian (inglês, homem)', lang: 'en-US' },
  { id: 'es-ES-AlvaroNeural', name: 'Álvaro (espanhol, homem)', lang: 'es-ES' },
  { id: 'es-ES-ElviraNeural', name: 'Elvira (espanhol, mulher)', lang: 'es-ES' },
];
const EDGE_IDS = new Set(EDGE_VOICES.map((v) => v.id));
const HF = 'https://huggingface.co/rhasspy/piper-voices/resolve/main';
const PIPER_VOICES = [
  { id: 'pt_PT-tugão-medium', name: 'Tugão (PT-PT, homem, local)', lang: 'pt-PT', dir: 'pt/pt_PT/tugão/medium', sha256: 'f90d87efaa88ba0d24018f7e74a0ea3feeddeb407bf46332322a3824e9451219' },
];
const PIPER_IDS = new Set(PIPER_VOICES.map((v) => v.id));
const MAX_CHARS = 3000;

/** Checked request: engine, voice, text, rate (-50..100 %), pitch (-20..20 Hz). Throws on bad input. */
function cleanRequest(req) {
  const engine = req?.engine === 'elevenlabs' ? 'elevenlabs' : req?.engine === 'piper' ? 'piper' : 'edge';
  const text = String(req?.text ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, MAX_CHARS);
  if (!text) throw new Error('Escreve o texto que a voz vai dizer');
  const clamp = (v, lo, hi) => Math.round(Math.max(lo, Math.min(hi, Number(v) || 0)));
  const rate = clamp(req?.rate, -50, 100);
  const pitch = clamp(req?.pitch, -20, 20);
  let voice = String(req?.voice ?? '');
  if (engine === 'edge' && !EDGE_IDS.has(voice)) voice = 'pt-PT-DuarteNeural';
  if (engine === 'elevenlabs' && !/^[A-Za-z0-9]{10,40}$/.test(voice)) voice = dubber.DEFAULT_VOICE;
  if (engine === 'piper' && !PIPER_IDS.has(voice)) voice = PIPER_VOICES[0].id;
  return { engine, text, voice, rate, pitch };
}

function runEdge({ text, voice, rate, pitch }, out, dir) {
  const txt = path.join(dir, `${path.basename(out, '.mp3')}.txt`);
  fs.writeFileSync(txt, text, 'utf8');
  const sign = (n, unit) => `${n >= 0 ? '+' : ''}${n}${unit}`;
  return new Promise((res, rej) =>
    execFile(PYTHON, ['-m', 'edge_tts', '-f', txt, '-v', voice, `--rate=${sign(rate, '%')}`, `--pitch=${sign(pitch, 'Hz')}`, '--write-media', out], { windowsHide: true, timeout: 120_000, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }, (err, _o, stderr) => {
      try {
        fs.rmSync(txt, { force: true });
      } catch {
        /* temp text file */
      }
      if (err) {
        const msg = String(stderr || err.message);
        return rej(new Error(/No module named/.test(msg) ? 'Falta o edge-tts no Python: pip install edge-tts' : `Edge TTS: ${msg.slice(0, 300)}`));
      }
      res();
    }),
  );
}

/** The Piper model on this PC (downloaded once, SHA-256 checked). */
async function piperModel(voice, modelsDir) {
  const v = PIPER_VOICES.find((x) => x.id === voice) || PIPER_VOICES[0];
  fs.mkdirSync(modelsDir, { recursive: true });
  const onnx = path.join(modelsDir, `${v.id}.onnx`);
  const json = `${onnx}.json`;
  if (!fs.existsSync(onnx) || !fs.existsSync(json)) {
    const get = async (url) => {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`Não consegui baixar a voz Piper (${r.status})`);
      return Buffer.from(await r.arrayBuffer());
    };
    const base = `${HF}/${encodeURI(v.dir)}/${encodeURIComponent(v.id)}.onnx`;
    const model = await get(base);
    if (crypto.createHash('sha256').update(model).digest('hex') !== v.sha256) throw new Error('A voz Piper baixada não confere (SHA-256)');
    const cfg = await get(`${base}.json`);
    JSON.parse(cfg.toString('utf8'));
    fs.writeFileSync(json, cfg);
    fs.writeFileSync(onnx, model);
  }
  return onnx;
}

function runPiper({ text, voice, rate }, out, dir) {
  return piperModel(voice, path.join(dir, '..', 'models', 'piper')).then(
    (model) =>
      new Promise((res, rej) => {
        const base = path.join(dir, path.basename(out, '.mp3'));
        const txt = `${base}.txt`;
        const wavFile = `${base}.wav`;
        fs.writeFileSync(txt, text, 'utf8');
        // rate -50..100 % -> length scale 2..0.5 (shorter phonemes = faster).
        const length = Math.max(0.5, Math.min(2, 1 / (1 + rate / 100)));
        execFile(PYTHON, ['-m', 'piper', '-m', model, '-i', txt, '-f', wavFile, '--length-scale', length.toFixed(3), '--sentence-silence', '0.25'], { windowsHide: true, timeout: 180_000, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }, (err, _o, stderr) => {
          const clean = () => {
            for (const f of [txt, wavFile]) {
              try {
                fs.rmSync(f, { force: true });
              } catch {
                /* temp */
              }
            }
          };
          if (err) {
            clean();
            const msg = String(stderr || err.message);
            return rej(new Error(/No module named/.test(msg) ? 'Falta o Piper no Python: pip install piper-tts' : `Piper: ${msg.slice(-300)}`));
          }
          execFile(FFMPEG, ['-v', 'error', '-y', '-i', wavFile, '-codec:a', 'libmp3lame', '-q:a', '2', out], { windowsHide: true, timeout: 60_000 }, (e2) => {
            clean();
            if (e2) return rej(new Error(`Piper: não consegui converter (${e2.message})`));
            res();
          });
        });
      }),
  );
}

/** Makes (or reuses) the speech file. Returns { file, engine, voice, cached }. */
async function speak(req, dir, spend = null) {
  const r = cleanRequest(req);
  fs.mkdirSync(dir, { recursive: true });
  const id = crypto.createHash('sha1').update(JSON.stringify(r)).digest('hex').slice(0, 16);
  const out = path.join(dir, `voz-${id}.mp3`);
  if (fs.existsSync(out) && fs.statSync(out).size > 1000) return { file: out, engine: r.engine, voice: r.voice, cached: true };
  let warn = '';
  if (r.engine === 'edge') await runEdge(r, out, dir);
  else if (r.engine === 'piper') await runPiper(r, out, dir);
  else {
    // ElevenLabs is paid: cost control first (electron/costs.cjs), then record what really ran.
    const usd = spend ? (spend.estimate('tts', { chars: r.text.length }).usd ?? 0) : 0;
    if (spend) warn = spend.gate(usd, {}, { canConfirm: false }).warn;
    const buf = await dubber.speak(r.text, { voiceId: r.voice });
    fs.writeFileSync(out, buf);
    spend?.record({ usd, service: 'elevenlabs', model: 'tts', kind: 'voz', note: r.text.slice(0, 80) });
  }
  if (!fs.existsSync(out) || fs.statSync(out).size < 1000) throw new Error('A voz saiu vazia (sem internet?)');
  return { file: out, engine: r.engine, voice: r.voice, cached: false, ...(warn ? { warn } : {}) };
}

/** Voices for the picker: the Edge list always, the ElevenLabs ones when the key is set. */
async function voices() {
  const out = { edge: EDGE_VOICES, elevenlabs: [], piper: PIPER_VOICES.map(({ id, name, lang }) => ({ id, name, lang })) };
  if (process.env.ELEVENLABS_API_KEY) {
    try {
      out.elevenlabs = (await dubber.listVoices()).map((v) => ({ id: v.id, name: v.name }));
    } catch {
      /* no access: only Edge */
    }
  }
  return out;
}

module.exports = { speak, voices, cleanRequest, EDGE_VOICES, PIPER_VOICES };
