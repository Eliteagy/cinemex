// Herk motion cards: the imported index and the HTML setup (electron/cards.cjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { prepareHtml, slotHtml, slotText, hexRgb } = require('../electron/cards.cjs');
const index = JSON.parse(fs.readFileSync(new URL('../motion/herk/index.json', import.meta.url), 'utf8'));

test('index: 406 cards, every one has a composition id and loads the local GSAP', () => {
  assert.equal(index.cards.length, 406);
  for (const c of index.cards) {
    assert.ok(c.comp, c.id);
    const html = fs.readFileSync(new URL(`../motion/herk/${c.file}`, import.meta.url), 'utf8');
    assert.ok(html.includes('../../../gsap.min.js'), c.id);
    assert.ok(!/cdn\.jsdelivr|unpkg\.com/.test(html), c.id);
  }
});

test('no AI Automation Society branding left in the copied files', () => {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
  for (const f of walk(new URL('../motion/herk', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1').replace(/%20/g, ' '))) {
    if (f.endsWith('.js') || f.endsWith('NOTICE.md')) continue;
    const s = fs.readFileSync(f, 'utf8');
    assert.ok(!/\bAIS\b|37BDF8/i.test(s), f);
  }
});

test('slot text: plain text escaped, *word* becomes <em>', () => {
  assert.equal(slotHtml('a <b> *casa* & mar'), 'a &lt;b&gt; <em>casa</em> &amp; mar');
  assert.equal(slotText('of learners who start <em>finish</em>'), 'of learners who start *finish*');
  assert.equal(hexRgb('#2b72e6'), '43, 114, 230');
  assert.equal(hexRgb('red'), null);
});

test('prepareHtml: base, accent, and the setup script right before GSAP', () => {
  const card = index.cards.find((c) => c.id === 'kallaway.t1-stat-donut');
  const html = fs.readFileSync(new URL(`../motion/herk/${card.file}`, import.meta.url), 'utf8');
  const out = prepareHtml(html, card, { slots: { stat: '45%', kicker: 'VENDAS', nope: 'x' }, knobs: { 'data-pct': 45 }, accent: '#e5383b' }, 'file:///C:/x/');
  assert.match(out, /<base href="file:\/\/\/C:\/x\/">/);
  assert.match(out, /--accent:#e5383b;--accent-rgb:229, 56, 59/);
  const setup = out.indexOf('"stat":"45%"');
  assert.ok(setup > 0 && setup < out.indexOf('gsap.min.js"'));
  assert.ok(!out.includes('"nope"'));
  assert.match(out, /"data-pct":45/);
});
