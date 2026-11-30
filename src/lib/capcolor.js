// Caption colours beyond the style: a colour per word, and a gradient on chosen words (or the whole
// caption). Shared by the preview (src/engine/caption.ts) and the export (electron/render.cjs), so
// both draw the same colours. Stored in clip.override (src/lib/capstyle.js cleanOverride):
//   wordColors: { "<word index>": "#RRGGBB" }
//   gradient:   { from, to, dir: 'h' | 'v', words: [indices] | undefined (= every word) }
// Horizontal gradients colour letter by letter (left to right over the word, or over the caption);
// vertical ones are drawn in BANDS horizontal stripes over the caption block, the same in both.

export const BANDS = 6;
export const GRAD_PRESETS = {
  dourado: ['#F6E27A', '#B8862B'],
  fogo: ['#FFD200', '#FF3D00'],
  oceano: ['#4FD1FF', '#2B5BFF'],
  neon: ['#FF2BD6', '#2BFFF0'],
  prata: ['#FFFFFF', '#8A8F98'],
};

const HEX = /^#[0-9A-F]{6}$/i;

/** Clean word colours and gradient (or undefined). */
export function cleanColors(o) {
  const out = {};
  if (o?.wordColors && typeof o.wordColors === 'object') {
    const wc = {};
    for (const [k, v] of Object.entries(o.wordColors).slice(0, 60)) if (/^\d{1,3}$/.test(k) && HEX.test(v)) wc[k] = v.toUpperCase();
    if (Object.keys(wc).length) out.wordColors = wc;
  }
  const g = o?.gradient;
  if (g && typeof g === 'object' && HEX.test(g.from) && HEX.test(g.to)) {
    const words = Array.isArray(g.words) ? [...new Set(g.words.filter((i) => Number.isInteger(i) && i >= 0 && i < 1000))].sort((a, b) => a - b).slice(0, 60) : undefined;
    out.gradient = { from: g.from.toUpperCase(), to: g.to.toUpperCase(), dir: g.dir === 'v' ? 'v' : 'h', ...(words && words.length ? { words } : {}) };
  }
  return out;
}

/** Colour between a and b (t 0..1), as #RRGGBB. */
export function mix(a, b, t) {
  const p = (h, i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  const c = [0, 1, 2].map((i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * Math.max(0, Math.min(1, t))));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

const inGradient = (g, i) => Boolean(g) && (!g.words || g.words.includes(i));

/**
 * How each word is painted: null (the style's colour), a colour, or one colour per letter
 * (horizontal gradient). Vertical gradients are not per letter: see bandColour.
 * `words` = the caption's words as shown (already upper-cased when the style is).
 */
export function wordPaint(o, words) {
  const { wordColors, gradient: g } = cleanColors(o);
  if (!wordColors && !g) return words.map(() => null);
  const letters = words.map((w) => Array.from(String(w)));
  // A gradient over the whole caption runs over all its letters; over chosen words, over each word.
  const whole = g && g.dir === 'h' && !g.words;
  const total = letters.reduce((a, l) => a + l.length, 0);
  let seen = 0;
  return letters.map((l, i) => {
    const start = seen;
    seen += l.length;
    if (g && g.dir === 'h' && inGradient(g, i)) {
      return l.map((_, k) => {
        const n = whole ? total : l.length;
        const pos = whole ? start + k : k;
        return mix(g.from, g.to, n > 1 ? pos / (n - 1) : 0);
      });
    }
    if (wordColors && wordColors[i]) return wordColors[i];
    return null;
  });
}

/** Words painted by the vertical gradient (indices), or an empty set. */
export function verticalWords(o, n) {
  const { gradient: g } = cleanColors(o);
  if (!g || g.dir !== 'v') return new Set();
  return new Set(Array.from({ length: n }, (_, i) => i).filter((i) => inGradient(g, i)));
}

/** Colour of band b (0..BANDS-1, top to bottom) of a vertical gradient. */
export function bandColour(o, b) {
  const { gradient: g } = cleanColors(o);
  return g ? mix(g.from, g.to, BANDS > 1 ? b / (BANDS - 1) : 0) : null;
}

/**
 * Band edges (fractions of the frame height) over a caption block centred at y with `lines` lines
 * of height `lineH` (fraction of the frame). Band b covers [edges[b], edges[b+1]].
 */
export function bandEdges(y, lines, lineH) {
  const top = y - (lines * lineH) / 2;
  const h = lines * lineH;
  return Array.from({ length: BANDS + 1 }, (_, i) => top + (h * i) / BANDS);
}
