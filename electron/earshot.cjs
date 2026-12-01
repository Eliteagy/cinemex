// earshot (Leonxlnx/earshot, MIT) on the Sound page: "ears" for the mix. The project's sound is
// mixed to a WAV exactly like the export (electron/audiomix.cjs), earshot measures it against
// professional references (loudness, peaks, hits, stereo, low end...) and returns concrete fixes,
// which Claude puts into Portuguese. earshot runs from its own venv (installed 30/10/2026).
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const KNOWN = [
  process.env.EARSHOT_BIN,
  path.join(os.homedir(), 'Documents', 'apps e wb sites ai', 'Elite Agency', 'Apollo OB Memoria', '20 - Resources', 'AI Tools', 'earshot', '.venv', 'Scripts', 'earshot.exe'),
  path.join(os.homedir(), '.local', 'bin', 'earshot'),
].filter(Boolean);

function findEarshot() {
  for (const f of KNOWN) if (fs.existsSync(f)) return f;
  const exe = process.platform === 'win32' ? 'earshot.exe' : 'earshot';
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    const f = path.join(dir, exe);
    if (dir && fs.existsSync(f)) return f;
  }
  return null;
}

/** Keeps the parts of earshot's critique the panel shows. */
function summarise(j) {
  const metrics = (Array.isArray(j?.metrics) ? j.metrics : []).map((m) => ({
    metric: String(m.metric || ''),
    label: String(m.label || m.metric || ''),
    value: typeof m.value === 'number' ? m.value : null,
    unit: String(m.unit || ''),
    status: String(m.status || ''),
    weight: String(m.weight || ''),
    range: Array.isArray(m.range) ? m.range : null,
  }));
  return {
    verdict: String(j?.verdict || ''),
    score: typeof j?.score === 'number' ? j.score : null,
    duration: Number(j?.duration) || 0,
    actions: (Array.isArray(j?.actions) ? j.actions : []).map((a) => ({ weight: String(a.weight || ''), metric: String(a.metric || ''), text: String(a.action || '') })),
    tips: (Array.isArray(j?.tips) ? j.tips : []).map(String),
    metrics,
  };
}

/** earshot critique --fast --json on a sound or video file. */
function critique(file, { signal, timeoutMs = 300_000 } = {}) {
  const bin = findEarshot();
  if (!bin) return Promise.reject(new Error('O earshot não está instalado (Apollo OB Memoria\\20 - Resources\\AI Tools\\earshot).'));
  return new Promise((resolve, reject) => {
    const p = execFile(bin, ['critique', '--fast', '--json', file], { windowsHide: true, timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } }, (err, out, errOut) => {
      if (err) return reject(new Error(`earshot: ${String(errOut || err.message).trim().split('\n').pop()}`));
      try {
        resolve(summarise(JSON.parse(String(out))));
      } catch {
        reject(new Error('earshot devolveu uma resposta que não percebi'));
      }
    });
    signal?.addEventListener('abort', () => p.kill());
  });
}

/** Prompt to put earshot's advice into European Portuguese (numbers and times unchanged). */
function translatePrompt(s) {
  return `Traduz para português de Portugal, curto e claro, para um editor de vídeo. Mantém números, unidades e tempos exatamente. Não acrescentes nada.
Responde SÓ com JSON {"actions":["..."],"tips":["..."],"labels":{"metric":"nome curto"}}.
actions: ${JSON.stringify(s.actions.map((a) => a.text))}
tips: ${JSON.stringify(s.tips)}
labels: ${JSON.stringify(Object.fromEntries(s.metrics.map((m) => [m.metric, m.label])))}`;
}

module.exports = { findEarshot, critique, summarise, translatePrompt };
