// G1's ear, the parts without a microphone: cutting speech out of the sound, and understanding the
// activation phrase ("Cinemex, ativar G1") and the one that sends G1 to sleep ("G1, desligar").

const RATE = 16000;
const FRAME = 1024;
const sec = (s) => Math.ceil((s * RATE) / FRAME);

/** Cuts pieces of speech out of a stream of 1024-sample frames (16 kHz). push() returns a piece when it ends. */
export function createCutter() {
  let noise = 0.004;
  let before = [];
  let piece = null;
  let quiet = 0;
  let loud = 0;
  const drop = () => ((piece = null), (quiet = loud = 0));
  return {
    get talking() {
      return Boolean(piece) && loud >= 3;
    },
    drop() {
      drop();
      before = [];
    },
    /** @param {Float32Array} f @param {{pause: number, max: number}} o seconds of silence that end a piece, and its longest length */
    push(f, o) {
      let sum = 0;
      for (const x of f) sum += x * x;
      const level = Math.sqrt(sum / f.length);
      const speech = level > Math.max(0.008, noise * (piece ? 1.8 : 2.8));
      if (!speech) noise += (level - noise) * 0.05;
      else if (level < noise * 6) noise += (level - noise) * 0.004; // a fan that starts is not speech for ever
      const frame = Float32Array.from(f);
      if (!piece) {
        before.push(frame);
        if (before.length > sec(0.35)) before.shift();
        if (!speech) return { level, piece: null };
        piece = before;
        before = [];
        quiet = 0;
        loud = 1;
        return { level, piece: null };
      }
      piece.push(frame);
      if (speech) (quiet = 0), loud++;
      else quiet++;
      if (quiet < sec(o.pause) && piece.length < sec(o.max)) return { level, piece: null };
      const done = loud >= sec(0.25) ? piece : null;
      drop();
      return { level, piece: done && toPcm(done) };
    },
  };
}

function toPcm(frames) {
  const out = new Int16Array(frames.reduce((n, f) => n + f.length, 0));
  let i = 0;
  for (const f of frames) for (const x of f) out[i++] = Math.max(-1, Math.min(1, x)) * 32767;
  return out;
}

const plain = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// What Whisper writes for "Cinemex"/"Cinemax" and for "G1".
const APP = '(?:[cs]in[ei]\\s?-?m[aei](?:x|ks|cs|k|s|ch|sh)?[a-z]*)';
const G1 = '(?:g\\s?-?\\s?1|g\\s?-?um|g[ei]\\s?-?\\s?(?:1|um)|j[ei]\\s?-?\\s?(?:1|um)|g\\s?-?one)';
const ON = '(?:a?c?tiv[a-z]*|ativ[a-z]*|liga[a-z]*|acord[a-z]*|abr[a-z]*|cham[a-z]*)';
const WAKE = new RegExp(`^\\W*(?:(?:ei|ola|ok|o)\\W+)?${APP}\\W+(?:${ON}\\W+)?(?:a\\W+|o\\W+)?${G1}(?![a-z0-9])`);
const SLEEP = new RegExp(`^\\W*(?:${APP}\\W+)?(?:${G1}\\W+(?:deslig[a-z]*|desativ[a-z]*|dorm[a-z]*|para de ouvir)|(?:deslig[a-z]*|desativ[a-z]*)\\W+(?:a\\W+)?${G1})\\W*$`);

/** Is this the activation phrase? rest = what was asked in the same breath ("…, corta aqui"). */
export function parseWake(text) {
  const raw = String(text ?? '').normalize('NFC');
  const m = WAKE.exec(plain(raw));
  // plain() keeps one character per letter, so the same position works in the original text
  return m ? { wake: true, rest: raw.slice(m[0].length).replace(/^[\s,.;:!?-]+/, '').trim() } : { wake: false, rest: '' };
}
export const isSleep = (text) => SLEEP.test(plain(text).trim());

/** The answer as it is read aloud: no markdown, at most a few sentences. */
export function spoken(text) {
  const t = String(text ?? '')
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/[*_`#>]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (t.length <= 320) return t;
  const cut = t.slice(0, 320);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return end > 80 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}
