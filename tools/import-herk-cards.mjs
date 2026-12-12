// Copies the Herk Edit Kit motion cards (MIT, Copyright (c) 2026 Nate Herk) into motion/herk/ and builds
// motion/herk/index.json. Re-runnable: node tools/import-herk-cards.mjs <herk-edit-kit folder>
//
// Changes made on the way in:
// - GSAP from the CDN -> motion/herk/gsap.min.js (Cinemex works offline; the render window blocks the network
//   except Google Fonts).
// - The kit's note says the AI Automation Society (AIS) brand is not licensed for reuse: its brand assets are not
//   copied, the "AIS" wording is removed from comments, and the AIS blue accent default is replaced by the
//   Cinemex blue. At render time the project's brand kit sets the accent anyway (electron/cards.cjs).
// - DESIGN.md / style.json / previews are not copied (they describe the AIS brand).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = process.argv[2];
if (!src || !fs.existsSync(path.join(src, 'style-library'))) {
  console.error('Usage: node tools/import-herk-cards.mjs <herk-edit-kit folder>');
  process.exit(1);
}
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'motion', 'herk');
const LIB = path.join(src, 'style-library');
const ACCENT = '#2b72e6';
const ACCENT_RGB = '43, 114, 230';

const deAis = (s) =>
  s
    .replace(/AIS[- ]blue[- ]tinted/g, 'accent-tinted')
    .replace(/AIS[- ]blue/g, 'accent blue')
    .replace(/AIS brand/g, 'brand')
    .replace(/\bAIS\b\s*/g, '');

function tokens(css) {
  return deAis(css)
    .replace(/#37BDF8/gi, ACCENT)
    .replace(/55,\s*189,\s*248/g, ACCENT_RGB);
}

const stripTags = (h) =>
  h
    .replace(/<(?!\/?em\b)[^>]+>/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .trim();

function parseCard(html, rel, style) {
  const head = (html.match(/<!--([\s\S]*?)-->/) ?? [])[1] ?? '';
  const lines = head.split('\n').map((l) => l.trim()).filter(Boolean);
  const title = (lines[0] ?? '').split('·').map((x) => x.trim());
  const comp = (html.match(/data-composition-id="([^"]+)"/) ?? [])[1] ?? '';
  const slots = [];
  const re = /data-slot="([\w-]+)"[^>]*>([\s\S]*?)<\/(?:div|span|p|h\d|li|em|b|strong|text|tspan)>/g;
  for (const m of html.matchAll(re)) if (!slots.some((s) => s.name === m[1])) slots.push({ name: m[1], text: stripTags(m[2]).slice(0, 200) });
  const slotLine = head.replace(/\s+/g, ' ').match(/Slots?:\s*(.*?)(?:\.\s|Knob|$)/i)?.[1] ?? '';
  for (const s of slots) {
    const hint = slotLine.match(new RegExp(`\\b${s.name}\\s*\\(([^)]*)\\)`))?.[1];
    if (hint) s.hint = hint.trim();
  }
  const knobs = [];
  for (const m of head.matchAll(/Knob:\s*(data-[\w-]+)\s+on\s+([^(.\n]+?)\s*\(([^)]*?)default\s+(-?[\d.]+)\)/g)) knobs.push({ attr: m[1], on: m[2].trim(), range: m[3].replace(/,\s*$/, '').trim(), def: Number(m[4]) });
  const transparent = /TRANSPARENT/.test(head) || /body\s*\{[^}]*background:\s*transparent/.test(html);
  const file = path.basename(rel, '.html');
  const tier = rel.split('/')[0];
  const purpose = tier === 'tier1' ? (file.split('-')[1] ?? 'outro') : 'overlay';
  const name = (title[title.length - 1] || file).replace(/\(.*?\)/g, '').trim();
  return {
    id: `${style}.${file}`,
    style,
    tier,
    purpose,
    name: name.charAt(0).toUpperCase() + name.slice(1).toLowerCase(),
    about: deAis(lines.slice(1).join(' ').split(/Slots?:|Knob:/)[0]).replace(/\s+/g, ' ').trim().slice(0, 240),
    file: `${style}/cards/${rel}`,
    comp,
    transparent,
    slots,
    knobs,
  };
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.copyFileSync(path.join(src, 'node_modules', 'gsap', 'dist', 'gsap.min.js'), path.join(OUT, 'gsap.min.js'));
const index = [];
const STYLES = { '01-vox-explainer': 'vox', '02-kallaway': 'kallaway' };
for (const [folder, style] of Object.entries(STYLES)) {
  const from = path.join(LIB, folder);
  const to = path.join(OUT, style);
  fs.mkdirSync(to, { recursive: true });
  fs.writeFileSync(path.join(to, 'tokens.css'), tokens(fs.readFileSync(path.join(from, 'tokens.css'), 'utf8')));
  for (const tier of fs.readdirSync(path.join(from, 'cards'))) {
    const dir = path.join(from, 'cards', tier);
    if (!fs.statSync(dir).isDirectory()) continue;
    fs.mkdirSync(path.join(to, 'cards', tier), { recursive: true });
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html')).sort()) {
      let html = fs.readFileSync(path.join(dir, f), 'utf8');
      html = deAis(html)
        .replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/gsap@[\d.]+\/dist\/gsap\.min\.js"><\/script>/g, '<script src="../../../gsap.min.js"></script>')
        .replace(/#37BDF8/gi, 'var(--accent)');
      if (/cdn\.jsdelivr|unpkg\.com/.test(html)) throw new Error(`${f}: still loads a script from a CDN`);
      fs.writeFileSync(path.join(to, 'cards', tier, f), html);
      const card = parseCard(html, `${tier}/${f}`, style);
      if (!card.comp) throw new Error(`${f}: no data-composition-id`);
      index.push(card);
    }
  }
}
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({ source: 'Herk Edit Kit (MIT, Copyright (c) 2026 Nate Herk)', count: index.length, cards: index }, null, 1));
fs.writeFileSync(
  path.join(OUT, 'NOTICE.md'),
  '# Herk motion cards\n\nCopied from Herk Edit Kit, https://github.com/nateherkai/herk-edit-kit (MIT License, Copyright (c) 2026 Nate Herk; full text in THIRD_PARTY_NOTICES.md).\nAI Automation Society brand assets are not included. GSAP (gsap.min.js) is under the GSAP Standard License, https://gsap.com/standard-license.\nRegenerate with `node tools/import-herk-cards.mjs <herk-edit-kit folder>`.\n',
);
const by = index.reduce((m, c) => ((m[`${c.style}/${c.purpose}`] = (m[`${c.style}/${c.purpose}`] ?? 0) + 1), m), {});
console.log(JSON.stringify({ cards: index.length, by, noSlots: index.filter((c) => !c.slots.length).length, transparent: index.filter((c) => c.transparent).length }, null, 1));
