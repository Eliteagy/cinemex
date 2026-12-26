// G1's ear: one Python process (engine/ear.py) that stays open while the microphone is on and turns
// short pieces of speech into text on this PC. The sound is never written to disk or sent anywhere.
const path = require('node:path');
const { spawn } = require('node:child_process');
const { PYTHON } = require('./bin.cjs');

const MAX_BYTES = 16000 * 2 * 40; // 40 s of 16 kHz int16
const NO_MODEL = 'Falta o modelo de voz neste PC. Cria legendas automáticas uma vez (descarrega-o) e tenta outra vez.';

function createEar(o = {}) {
  const start = o.spawn || (() => spawn(PYTHON, ['-B', '-E', '-P', path.join(__dirname, '..', 'engine', 'ear.py')], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }));
  let child = null;
  let id = 0;
  const waiting = new Map();
  function fail(p, message) {
    if (child === p) child = null;
    for (const [k, w] of waiting) {
      if (w.p !== p) continue;
      waiting.delete(k);
      clearTimeout(w.timer);
      w.reject(new Error(message));
    }
  }
  function open() {
    if (child) return child;
    const p = (child = start());
    let buf = '';
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', (c) => {
      buf += c;
      for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) {
        let m;
        try {
          m = JSON.parse(buf.slice(0, i));
        } catch {
          continue;
        }
        if (m.error === 'no-model') fail(p, NO_MODEL);
        const w = waiting.get(m.id);
        if (!w) continue;
        waiting.delete(m.id);
        clearTimeout(w.timer);
        m.error ? w.reject(new Error(m.error)) : w.resolve({ text: String(m.text || ''), sure: Boolean(m.sure) });
      }
    });
    p.stdin.on('error', () => {});
    p.on('error', (e) => fail(p, e.code === 'ENOENT' ? 'Python não encontrado' : e.message));
    p.on('close', () => fail(p, 'O ouvido da G1 fechou'));
    return p;
  }
  return {
    /** Starts the process, so the first words do not wait for the model. */
    warm: () => void open(),
    hear(bytes, mode) {
      const buf = bytes instanceof ArrayBuffer ? Buffer.from(bytes) : ArrayBuffer.isView(bytes) ? Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength) : null;
      if (!buf || buf.length < 3200 || buf.length > MAX_BYTES || buf.length % 2) return Promise.reject(new Error('Som inválido'));
      const p = open();
      const n = ++id;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          waiting.delete(n);
          reject(new Error('O ouvido da G1 demorou demasiado'));
          p.kill();
        }, 90_000);
        waiting.set(n, { p, resolve, reject, timer });
        p.stdin.write(`${JSON.stringify({ id: n, mode: mode === 'command' ? 'command' : 'wake', bytes: buf.length })}\n`);
        p.stdin.write(buf);
      });
    },
    stop() {
      const p = child;
      if (!p) return;
      fail(p, 'Ouvido desligado');
      p.kill();
    },
  };
}

module.exports = { createEar, NO_MODEL };
