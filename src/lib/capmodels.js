// Caption models ("Modelos de legendas"): a whole caption look, not just a style. A model says how
// the words of each caption block are split between big text BEHIND the person (cut out by a person
// "front" mask) and small text IN FRONT of them, and with which fonts, colours and sizes. Used by the
// Shorts panel (electron/shorts.cjs), by "Aplicar modelo" on the timeline (src/aiActions.ts) and by
// the MCP tools. The Gui's own models are saved in userData/caption-models.json (electron/capmodels.cjs)
// and always pass through validateModel, so a hand-edited file cannot inject anything.
//
// Kinds:
//   atras-frente  main word big behind the head, the other words small on the chest (Vitor)
//   gigante       one word at a time, every word big behind the head, nothing in front
//   duas-linhas   the block in two big lines behind the person (top line bigger), magazine cover
//   cinematico    reference reels ("Old Money"): the speech word by word in a clean sans in front of the
//                 person, and every few seconds ONE giant word behind the head (serif capitals; money and
//                 result words in the italic, or in the accent colour when there is no italic), held about
//                 a second, with a pop on the sound track
//   editorial     premium reels: the speech word by word in a thin serif in front of the person, and every
//                 few blocks a key moment as a stacked title behind the head: heavy sans lines with the
//                 keyword in a gold italic serif (styles editorial-palavra / editorial-titulo)
// accent: words in the accent colour (numbers, money, %, a word list) - "Atrás com cor".
import { cleanWord, metricsOf, pickKeyword } from './emphasis.js';

export const MODEL_KINDS = ['atras-frente', 'gigante', 'duas-linhas', 'editorial', 'cinematico'];
export const ED_WORD_STYLE = 'editorial-palavra';
export const ED_TITLE_STYLE = 'editorial-titulo';
const ED_GOLD = '#EAD39A';
const ED_SANS = 'Poppins ExtraBold';
const ED_SERIF = 'Cormorant Garamond Medium';
export const BACK_STYLE = 'atras-grande';
export const FRONT_STYLE = 'frente-peito';

const ACCENT_WORDS = ['vendido', 'vendida', 'vendidos', 'casa', 'casas', 'dinheiro', 'euros', 'milhões', 'mil', 'grátis', 'hoje', 'agora', 'nunca', 'sempre', 'riqueza', 'rico', 'lucro', 'investimento', 'imóvel', 'moradia', 'apartamento'];

export const BUILTIN_MODELS = {
  vitor: {
    label: 'Atrás + frente (Vitor)',
    kind: 'atras-frente',
    maxWords: 3,
    back: { font: 'Inter Black', color: '#FFFFFF', width: 0.85, maxSize: 0.2, lift: 0.55 },
    front: { font: 'Inter Bold', color: '#FFFFFF', size: 0.05, drop: 2.6 },
  },
  'atras-cor': {
    label: 'Atrás com cor',
    kind: 'atras-frente',
    maxWords: 3,
    back: { font: 'Inter Black', color: '#FFFFFF', width: 0.85, maxSize: 0.2, lift: 0.55 },
    front: { font: 'Inter Bold', color: '#FFFFFF', size: 0.05, drop: 2.6 },
    accent: { color: '#D4AF37', numbers: true, words: ACCENT_WORDS },
  },
  gigante: {
    label: 'Palavra gigante só atrás',
    kind: 'gigante',
    maxWords: 1,
    back: { font: 'Inter Black', color: '#FFFFFF', width: 0.9, maxSize: 0.26, lift: 0.45 },
  },
  editorial: {
    label: 'Editorial (serifada + título dourado)',
    kind: 'editorial',
    maxWords: 4,
    every: 4,
    back: { font: 'Poppins ExtraBold', color: '#FFFFFF', width: 0.9, maxSize: 0.135, lift: 1.6 },
    front: { font: 'Cormorant Garamond Medium', color: '#FFFFFF', size: 0.052, drop: 2.2 },
    accent: { color: '#EAD39A', numbers: true, words: [] },
  },
  cinema: {
    label: 'Cinema (título dourado atrás)',
    kind: 'atras-frente',
    look: 'cinema',
    maxWords: 3,
    back: { font: 'Cormorant Garamond Medium', color: '#E8D08A', width: 0.9, maxSize: 0.14, lift: 0.55 },
    front: { font: 'Cormorant Garamond Medium', color: '#FFFFFF', size: 0.034, drop: 1.3 },
  },
  miami: {
    label: 'Miami (palavra serifada + palavra grande)',
    kind: 'editorial',
    maxWords: 1,
    every: 4,
    back: { font: 'Inter Black', color: '#FFFFFF', width: 0.9, maxSize: 0.12, lift: 1.6 },
    front: { font: 'Cormorant Garamond Medium', color: '#FFFFFF', size: 0.05, drop: 2.2 },
    accent: { color: '#39E639', numbers: true, words: ['dinheiro', 'money', 'euros', 'mil', 'milhões', 'lucro', 'rico', 'riqueza', 'investimento', 'vendido'] },
  },
  cinematico: {
    label: 'Cinematográfico (Old Money)',
    kind: 'cinematico',
    maxWords: 4,
    every: 2.5,
    hold: 1.1,
    sfx: true,
    back: { font: 'Bodoni Old Money', italic: 'Bodoni Old Money Italic', color: '#F4EEE2', width: 0.8, maxSize: 0.14, lift: 0.9 },
    front: { font: 'Didact Gothic', color: '#FFFFFF', size: 0.048, drop: 2.4 },
    accent: { color: '#F4EEE2', numbers: true, words: ['dinheiro', 'retorno', 'resultado', 'resultados', 'lucro', 'euros', 'milhões', 'mil', 'vendido', 'vendida', 'rico', 'riqueza', 'investimento', 'valor', 'preço'] },
  },
  'cinematico-miami': {
    label: 'Cinematográfico (Miami)',
    kind: 'cinematico',
    maxWords: 4,
    every: 2.5,
    hold: 1.1,
    sfx: true,
    back: { font: 'Inter Black', color: '#FFFFFF', width: 0.86, maxSize: 0.15, lift: 0.9 },
    front: { font: 'Cormorant Garamond Medium', color: '#FFFFFF', size: 0.05, drop: 2.4 },
    accent: { color: '#2BD52B', numbers: true, words: ['dinheiro', 'retorno', 'resultado', 'resultados', 'lucro', 'euros', 'milhões', 'mil', 'vendido', 'vendida', 'rico', 'riqueza', 'investimento', 'valor', 'preço', 'money'] },
  },
  'duas-linhas': {
    label: 'Duas linhas atrás',
    kind: 'duas-linhas',
    maxWords: 4,
    back: { font: 'Inter Black', color: '#FFFFFF', width: 0.88, maxSize: 0.17, lift: 0.5 },
  },
};

const HEX = /^#[0-9A-F]{6}$/i;
/** Lighter top colour of the cinema gold gradient (60 % towards white). */
const mixLight = (hex) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) + (255 - parseInt(hex.slice(i, i + 2), 16)) * 0.6).toString(16).padStart(2, '0')).join('').toUpperCase();
const clamp = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
const r3 = (n) => Math.round(n * 1000) / 1000;
const hex = (v, d) => (typeof v === 'string' && HEX.test(v) ? v.toUpperCase() : d);
// Font names end up in the ASS file: letters, digits, spaces and a few signs only.
const font = (v, d) => (typeof v === 'string' && /^[\p{L}\p{N} ._&'-]{1,64}$/u.test(v.trim()) ? v.trim() : d);

/** A clean model (or null): every field clamped, unknown fields dropped. */
export function validateModel(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const kind = MODEL_KINDS.includes(raw.kind) ? raw.kind : null;
  if (!kind) return null;
  const label = String(raw.label ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 60) || 'O meu modelo';
  const b = raw.back || {};
  const out = {
    label,
    kind,
    maxWords: Math.round(clamp(raw.maxWords, 1, 5, kind === 'gigante' ? 1 : kind === 'duas-linhas' || kind === 'editorial' ? 4 : 3)),
    back: {
      font: font(b.font, kind === 'editorial' ? ED_SANS : 'Inter Black'),
      color: hex(b.color, '#FFFFFF'),
      width: r3(clamp(b.width, 0.4, 0.98, 0.85)),
      maxSize: r3(clamp(b.maxSize, 0.06, 0.32, 0.2)),
      lift: r3(clamp(b.lift, -1, 3, kind === 'editorial' ? 1.6 : 0.55)),
    },
  };
  if (kind === 'editorial') {
    out.every = Math.round(clamp(raw.every, 2, 10, 4));
    const f = raw.front || {};
    out.front = { font: font(f.font, ED_SERIF), color: hex(f.color, '#FFFFFF'), size: r3(clamp(f.size, 0.025, 0.1, 0.052)), drop: r3(clamp(f.drop, 1, 6, 2.2)) };
  }
  if (kind === 'gigante') out.maxWords = 1;
  if (kind === 'cinematico') {
    out.every = r3(clamp(raw.every, 1, 10, 2.5));
    out.hold = r3(clamp(raw.hold, 0.4, 3, 1.1));
    out.sfx = raw.sfx !== false;
    const it = font(b.italic, '');
    if (it) out.back.italic = it;
    const f = raw.front || {};
    out.front = { font: font(f.font, 'Didact Gothic'), color: hex(f.color, '#FFFFFF'), size: r3(clamp(f.size, 0.025, 0.1, 0.048)), drop: r3(clamp(f.drop, 1, 6, 2.4)) };
  }
  // Cinema look: serif capitals with a gold gradient and glow behind, thin tracked capitals in front.
  if (raw.look === 'cinema' && kind !== 'editorial') out.look = 'cinema';
  if (kind === 'atras-frente') {
    const f = raw.front || {};
    out.front = { font: font(f.font, 'Inter Bold'), color: hex(f.color, '#FFFFFF'), size: r3(clamp(f.size, 0.025, 0.1, 0.05)), drop: r3(clamp(f.drop, 1, 6, 2.6)) };
  }
  if (raw.accent && typeof raw.accent === 'object') {
    const a = raw.accent;
    const words = Array.isArray(a.words) ? [...new Set(a.words.map((w) => cleanWord(String(w)).toLowerCase()).filter((w) => w && w.length <= 30))].slice(0, 100) : [];
    if (HEX.test(a.color ?? '') && (a.numbers || words.length)) out.accent = { color: a.color.toUpperCase(), numbers: Boolean(a.numbers), words };
  }
  return out;
}

/** Store file content -> { version, models } with only valid models and safe ids. */
export function validateModelStore(raw) {
  const models = {};
  const src = raw && typeof raw === 'object' && raw.models && typeof raw.models === 'object' ? raw.models : {};
  for (const [id, m] of Object.entries(src)) {
    if (!isModelId(id) || BUILTIN_MODELS[id]) continue;
    const v = validateModel(m);
    if (v) models[id] = v;
  }
  return { version: 1, models };
}

export const isModelId = (id) => typeof id === 'string' && /^u-[a-z0-9][a-z0-9-]{0,40}$/.test(id);

/** New id for a saved model from its name: u-<slug>, unique among `taken`. */
export function modelIdFor(label, taken = new Set()) {
  const base =
    'u-' +
    (String(label || 'modelo')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 30) || 'modelo');
  let id = base;
  for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
  return id;
}

/** Is this word an accent word of the model? */
export function isAccent(word, accent) {
  if (!accent) return false;
  const w = String(word);
  if (accent.numbers && /\d|€|%|\$/.test(w)) return true;
  return accent.words.includes(cleanWord(w).toLowerCase());
}

/**
 * Size (libass line height, fraction of the frame height) that makes `text` span `width` of the
 * frame. Capitals of heavy grotesques average ~0.70 em; 0.74 leaves a margin.
 */
export function fitSize(text, font, width, maxSize, W, H) {
  const m = metricsOf(font);
  const emPerSize = m.upem / (m.a + m.d);
  const n = Math.max(4, [...String(text)].length);
  return r3(Math.max(0.05, Math.min(maxSize, (width * W) / (0.74 * emPerSize * n * H))));
}

/**
 * Caption clips for a model. `groups` = caption blocks from captionClipsFor (start, out, text,
 * words with block-local times), W/H = canvas, face = { y, h } of the speaker's face (fractions of
 * the height) or null. Returns { back, front } clip bodies without ids (tracks: behind / in front).
 */
export function modelCaptions(model, groups, W, H, face, { keywords } = {}) {
  const m = validateModel(model);
  if (!m) throw new Error('Modelo de legendas inválido');
  const fy = face?.y > 0.05 && face.y < 0.85 ? face.y : 0.3;
  const fh = face?.h > 0.01 && face.h < 0.4 ? face.h : 0.07;
  const headTop = fy - fh * m.back.lift;
  const back = [];
  const front = [];
  const backClip = (text, start, out, size, y, words) => {
    const accent = m.accent && words.some((w) => isAccent(w.w, m.accent));
    const color = accent ? m.accent.color : m.back.color;
    if (m.look === 'cinema') {
      const ov = { ...(m.back.font !== 'Cormorant Garamond Medium' ? { font: m.back.font } : {}), gradient: { from: mixLight(color), to: '#B8862B', dir: 'v' } };
      return { text, style: 'atras-cinema', start, in: 0, out, size, y: r3(Math.max(size * 0.55, y)), words: [{ w: text, s: 0, e: out }], override: ov };
    }
    const override = { ...(m.back.font !== 'Inter Black' ? { font: m.back.font } : {}), ...(color !== '#FFFFFF' ? { color, highlight: color } : {}) };
    return { text, style: BACK_STYLE, start, in: 0, out, size, y: r3(Math.max(size * 0.55, y)), words: [{ w: text, s: 0, e: out }], ...(Object.keys(override).length ? { override } : {}) };
  };
  if (m.kind === 'editorial') return editorialCaptions(m, groups, fy, fh, keywords);
  if (m.kind === 'cinematico') return cinematicCaptions(m, groups, W, H, fy, fh, keywords);
  for (const [gi, g] of groups.entries()) {
    const ws = g.words?.length ? g.words : String(g.text).split(/\s+/).filter(Boolean).map((w) => ({ w, s: 0, e: g.out }));
    if (!ws.length) continue;
    if (m.kind === 'duas-linhas' && ws.length > 1) {
      // Top line = first half (bigger), bottom line = second half, both behind the person.
      const cut = Math.ceil(ws.length / 2);
      const top = ws.slice(0, cut).map((w) => cleanWord(w.w)).join(' ').toUpperCase();
      const bot = ws.slice(cut).map((w) => cleanWord(w.w)).join(' ').toUpperCase();
      const s1 = fitSize(top, m.back.font, m.back.width, m.back.maxSize, W, H);
      const s2 = Math.min(fitSize(bot, m.back.font, m.back.width, m.back.maxSize * 0.8, W, H), s1 * 0.85);
      // The pair keeps its spacing: when the top line would leave the frame, both lines move down
      // together (clamping only the top one stacked it on the bottom one).
      const gap = (s1 + s2) * 0.55;
      const y1 = Math.max(s1 * 0.55, headTop - gap);
      const y2 = y1 + gap;
      back.push(backClip(top, g.start, g.out, s1, y1, ws.slice(0, cut)));
      back.push(backClip(bot, g.start, g.out, r3(s2), y2, ws.slice(cut)));
      continue;
    }
    const picked = keywords?.[gi];
    const k = m.kind === 'atras-frente' ? (Number.isInteger(picked) && picked < ws.length ? picked : pickKeyword(ws.map((w) => w.w))) : 0;
    if (k >= 0) {
      const text = (m.kind === 'atras-frente' ? cleanWord(ws[k].w) : ws.map((w) => cleanWord(w.w)).join(' ')).toUpperCase();
      if (text) back.push(backClip(text, g.start, g.out, fitSize(text, m.back.font, m.back.width, m.back.maxSize, W, H), headTop, m.kind === 'atras-frente' ? [ws[k]] : ws));
    }
    if (m.kind !== 'atras-frente') continue;
    const rest = ws.filter((_, i) => i !== k);
    if (!rest.length) continue;
    const f = m.front;
    const cine = m.look === 'cinema';
    const override = cine ? { ...(f.font !== 'Cormorant Garamond Medium' ? { font: f.font } : {}), ...(f.color !== '#FFFFFF' ? { color: f.color, highlight: f.color } : {}) } : { ...(f.font !== 'Inter Bold' ? { font: f.font } : {}), ...(f.color !== '#FFFFFF' ? { color: f.color, highlight: f.color } : {}) };
    front.push({ text: rest.map((w) => w.w).join(' '), style: cine ? 'frente-cinema' : FRONT_STYLE, start: g.start, in: 0, out: g.out, size: f.size, y: r3(Math.min(0.85, fy + Math.max(fh * f.drop, 0.09))), words: rest, ...(Object.keys(override).length ? { override } : {}) });
  }
  return { back, front };
}

const wordsOf = (g) => (g.words?.length ? g.words : String(g.text).split(/\s+/).filter(Boolean).map((w) => ({ w, s: 0, e: g.out })));

/**
 * Which blocks become key moments: the first one (the hook), then the strongest block in each run of
 * `every` blocks (a question, a number or an accent word scores; the AI's keyword pick counts too).
 */
export function keyMoments(groups, every, accent) {
  const score = (g) => {
    const t = wordsOf(g).map((w) => w.w).join(' ');
    return (/\?/.test(t) ? 3 : 0) + (/\d|€|%/.test(t) ? 2 : 0) + wordsOf(g).filter((w) => isAccent(w.w, accent)).length + Math.min(2, wordsOf(g).length / 2);
  };
  const keys = new Set();
  if (groups.length) keys.add(0);
  for (let from = 1; from < groups.length; from += every) {
    let best = -1;
    let bestS = -1;
    for (let i = from; i < Math.min(groups.length, from + every); i++) {
      if (keys.has(i - 1) || wordsOf(groups[i]).length < 2) continue;
      const sc = score(groups[i]);
      if (sc > bestS) (bestS = sc), (best = i);
    }
    if (best >= 0) keys.add(best);
  }
  return keys;
}

function editorialCaptions(m, groups, fy, fh, keywords) {
  const back = [];
  const front = [];
  const keys = keyMoments(groups, m.every ?? 4, m.accent);
  // Title anchor (first row) above the head; the keyword row passes behind the hair.
  const titleY = r3(Math.max(0.09, Math.min(0.32, fy - fh * m.back.lift - 0.06)));
  const wordY = r3(Math.min(0.78, fy + Math.max(fh * m.front.drop, 0.1)));
  const titleOv = {
    ...(m.back.font !== ED_SANS ? { font: m.back.font } : {}),
    ...(m.back.color !== '#FFFFFF' ? { color: m.back.color, highlight: m.back.color } : {}),
    ...(m.accent && m.accent.color !== ED_GOLD ? { keywordColor: m.accent.color } : {}),
  };
  const wordOv = { ...(m.front.font !== ED_SERIF ? { font: m.front.font } : {}), ...(m.front.color !== '#FFFFFF' ? { color: m.front.color, highlight: m.front.color } : {}) };
  for (const [gi, g] of groups.entries()) {
    const ws = wordsOf(g);
    if (!ws.length) continue;
    if (keys.has(gi)) {
      const picked = keywords?.[gi];
      const k = Number.isInteger(picked) && picked >= 0 && picked < ws.length ? picked : pickKeyword(ws.map((w) => w.w));
      back.push({ text: ws.map((w) => w.w).join(' '), style: ED_TITLE_STYLE, start: g.start, in: 0, out: g.out, y: titleY, words: ws, keyword: k >= 0 ? k : -1, ...(Object.keys(titleOv).length ? { override: titleOv } : {}) });
      continue;
    }
    // One word at a time, each until the next one starts (short gaps bridged, never under 0.18 s).
    for (const [i, w] of ws.entries()) {
      const s = Math.max(0, w.s);
      const next = i + 1 < ws.length ? ws[i + 1].s : g.out;
      const out = r3(Math.max(0.18, Math.min(next, s + 1.2) - s));
      const text = String(w.w).trim();
      if (!text) continue;
      front.push({ text, style: ED_WORD_STYLE, start: r3(g.start + s), in: 0, out, size: m.front.size, y: wordY, words: [{ w: text, s: 0, e: out }], ...(Object.keys(wordOv).length ? { override: wordOv } : {}) });
    }
  }
  return { back, front };
}

/**
 * Cinematic model. Front: every spoken word on its own, each until the next one starts (words that
 * start within 0.14 s of each other share one caption, so nothing overlaps). Back: at most one giant
 * word every `every` seconds, picked per block (accent word first, then the AI's / automatic keyword,
 * words of 4+ letters only), held `hold` s or until the next giant word; accent words use the italic
 * in Title case, the others are capitals. A giant word is not repeated in front.
 */
function cinematicCaptions(m, groups, W, H, fy, fh, keywords) {
  const words = [];
  const giants = [];
  let lastBack = -Infinity;
  for (const [gi, g] of groups.entries()) {
    const ws = wordsOf(g);
    if (!ws.length) continue;
    const at = (w) => r3(g.start + Math.max(0, w.s));
    let k = ws.findIndex((w) => isAccent(w.w, m.accent) && cleanWord(w.w).length >= 4);
    if (k < 0) {
      const picked = keywords?.[gi];
      k = Number.isInteger(picked) && picked >= 0 && picked < ws.length ? picked : pickKeyword(ws.map((w) => w.w));
    }
    if (k >= 0 && cleanWord(ws[k].w).length < 4) k = -1;
    if (k >= 0 && at(ws[k]) - lastBack >= m.every) {
      lastBack = at(ws[k]);
      giants.push({ w: ws[k], start: lastBack, accent: isAccent(ws[k].w, m.accent) });
    } else k = -1;
    ws.forEach((w, i) => i !== k && String(w.w).trim() && words.push({ text: String(w.w).trim(), start: at(w), end: r3(g.start + Math.max(0, w.e ?? w.s)) }));
  }
  const back = giants.map((gw, i) => {
    const clean = cleanWord(gw.w.w);
    const italic = gw.accent && m.back.italic;
    const text = italic ? clean.charAt(0).toUpperCase() + clean.slice(1).toLowerCase() : clean.toUpperCase();
    const fnt = italic ? m.back.italic : m.back.font;
    const next = giants[i + 1]?.start ?? Infinity;
    const out = r3(Math.max(0.3, Math.min(m.hold, next - gw.start - 0.05)));
    // Italic lower case is narrower than capitals: let it grow a little more.
    const size = italic ? Math.min(m.back.maxSize, r3(fitSize(text, fnt, m.back.width, m.back.maxSize, W, H) * 1.12)) : fitSize(text, fnt, m.back.width, m.back.maxSize, W, H);
    // Without an italic font, accent words stand out by the accent colour (Miami: green money).
    const color = gw.accent && !m.back.italic && m.accent ? m.accent.color : m.back.color;
    const override = { font: fnt, ...(color !== '#FFFFFF' ? { color, highlight: color } : {}) };
    // Centre of the word just above the eyes: the top of the head covers its lower part.
    const y = r3(Math.max(size * 0.55, fy - fh * m.back.lift));
    return { text, style: BACK_STYLE, start: gw.start, in: 0, out, size, y, words: [{ w: text, s: 0, e: out }], override };
  });
  words.sort((a, b) => a.start - b.start);
  const merged = [];
  for (const w of words) {
    const last = merged[merged.length - 1];
    if (last && w.start - last.start < 0.14) (last.text += ' ' + w.text), (last.end = Math.max(last.end, w.end));
    else merged.push({ ...w });
  }
  const f = m.front;
  const override = { ...(f.font !== 'Inter Bold' ? { font: f.font } : {}), ...(f.color !== '#FFFFFF' ? { color: f.color, highlight: f.color } : {}) };
  const ov = Object.keys(override).length ? { override } : {};
  const y = r3(Math.min(0.85, fy + Math.max(fh * f.drop, 0.09)));
  const cap = (text, start, out, extra) => ({ text, style: FRONT_STYLE, start, in: 0, out: r3(out), size: f.size, y, words: [{ w: text, s: 0, e: r3(out) }], ...ov, ...extra });
  // Around each giant word, like the reference reels: the words just before it small at the top
  // left, the words just after it small at the bottom right, all three held until the giant word
  // goes, all behind the person. Every other word stays on the chest, one at a time.
  const used = new Set();
  const trio = [];
  const bare = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  for (const g of back) {
    const gEnd = g.start + g.out;
    const gw = bare(g.text);
    const tokens = (list) => list.flatMap((w) => w.text.split(/\s+/)).filter((t) => t && bare(t) !== gw);
    // Two words on each side at most. A word that does not fit stays on the chest: none is ever lost.
    const nearest = (list) => {
      const pick = [];
      for (const w of list) {
        if (pick.length && tokens([...pick, w]).length > 2) break;
        pick.push(w);
      }
      return pick;
    };
    const before = nearest(merged.filter((w) => !used.has(w) && w.start < g.start && w.start >= g.start - 0.8).reverse()).reverse();
    const after = nearest(merged.filter((w) => !used.has(w) && w.start >= g.start && w.start < gEnd));
    const bt = tokens(before).join(' ');
    const at2 = tokens(after).join(' ');
    for (const w of before) used.add(w);
    if (at2 !== bt) for (const w of after) used.add(w);
    const small = r3(f.size * 0.93);
    if (bt) trio.push(cap(bt, before[0].start, gEnd - before[0].start, { x: 0.3, y: r3(Math.max(0.05, g.y - g.size * 0.55)), size: small, words: undefined }));
    if (at2 && at2 !== bt) trio.push(cap(at2, after[0].start, gEnd - after[0].start, { x: 0.75, y: r3(g.y + g.size * 0.45), size: small, words: undefined }));
  }
  for (const c of trio) delete c.words;
  const rest = merged.filter((w) => !used.has(w));
  const starts = [...rest.map((w) => w.start), ...trio.map((c) => c.start)].sort((p, q) => p - q);
  const front = rest.map((w) => {
    const next = starts.find((t) => t > w.start + 1e-6) ?? Infinity;
    // Until the next word (short gaps bridged, at most 1.2 s on screen), never over it.
    return cap(w.text, w.start, Math.max(0.1, Math.min(next - w.start, Math.max(w.end - w.start, 0.25), 1.2)));
  });
  // The small words of the trio go behind the person too, with the giant word.
  back.push(...trio);
  back.sort((p, q) => p.start - q.start);
  return { back, front };
}

/** Grouping options for captionClipsFor that suit the model. */
export const groupingFor = (model) => {
  const m = validateModel(model);
  // Editorial keeps the punctuation: "morning," and the question mark of a key moment are part of the look.
  return { style: FRONT_STYLE, stripPunct: m?.kind !== 'editorial', maxWords: m?.maxWords ?? 3 };
};
