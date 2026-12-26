// Caption models ("Modelos de legendas"): validation, the saved-models store and the caption layout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { BUILTIN_MODELS, validateModel, modelCaptions, isAccent, fitSize, validateModelStore } from '../src/lib/capmodels.js';

const require = createRequire(import.meta.url);
const { createModelStore } = require('../electron/capmodels.cjs');
const W = 1080;
const H = 1920;
const g = (start, ...ws) => ({ start, in: 0, out: 1.2, text: ws.join(' '), words: ws.map((w, i) => ({ w, s: i * 0.3, e: i * 0.3 + 0.25 })) });
const face = { y: 0.3, h: 0.08 };

test('built-in models are valid and keep their values', () => {
  for (const [id, m] of Object.entries(BUILTIN_MODELS)) assert.deepEqual(validateModel(m), m, id);
  assert.equal(Object.keys(BUILTIN_MODELS).length, 9);
});

test('validation clamps numbers and drops unsafe fonts, colours and unknown kinds', () => {
  assert.equal(validateModel({ kind: 'nope' }), null);
  const m = validateModel({ kind: 'atras-frente', label: 'X\u0000', back: { font: 'Evil}{\b1', color: 'red', width: 9, maxSize: -1 }, front: { size: 1 }, accent: { color: '#00ff00', words: ['Casa!', 'casa'] } });
  assert.equal(m.label, 'X');
  assert.equal(m.back.font, 'Inter Black');
  assert.equal(m.back.color, '#FFFFFF');
  assert.equal(m.back.width, 0.98);
  assert.equal(m.back.maxSize, 0.06);
  assert.equal(m.front.size, 0.1);
  assert.deepEqual(m.accent, { color: '#00FF00', numbers: false, words: ['casa'] });
  assert.equal(validateModel({ kind: 'gigante', maxWords: 4 }).maxWords, 1);
  assert.equal(validateModel({ kind: 'gigante' }).front, undefined);
});

test('atras-frente: keyword big behind the head, the rest small on the chest', () => {
  const { back, front } = modelCaptions(BUILTIN_MODELS.vitor, [g(0, 'a', 'casa', 'vendida'), g(2, 'em', 'dois', 'semanas')], W, H, face);
  assert.deepEqual(back.map((c) => c.text), ['VENDIDA', 'SEMANAS']);
  assert.ok(back.every((c) => c.style === 'atras-grande' && c.y < face.y && c.size > 0.1));
  assert.deepEqual(front.map((c) => c.text), ['a casa', 'em dois']);
  assert.ok(front.every((c) => c.style === 'frente-peito' && c.y > face.y + face.h));
});

test('atras-cor: accent words and numbers get the accent colour', () => {
  const { back } = modelCaptions(BUILTIN_MODELS['atras-cor'], [g(0, 'muita', 'gente'), g(2, 'casa', 'vendida'), g(4, 'por', '300', 'mil')], W, H, face);
  const colour = (t) => back.find((c) => c.text === t)?.override?.color;
  assert.equal(colour('GENTE'), undefined);
  assert.equal(colour('VENDIDA'), '#D4AF37', 'casa/vendida are accent words');
  assert.equal(back.find((c) => c.text === 'VENDIDA').override.highlight, '#D4AF37', 'the spoken word too');
  assert.ok(isAccent('300', BUILTIN_MODELS['atras-cor'].accent));
  assert.ok(isAccent('15%', BUILTIN_MODELS['atras-cor'].accent));
});

test('gigante: every word big behind, nothing in front; duas-linhas: two lines, top bigger', () => {
  const gig = modelCaptions(BUILTIN_MODELS.gigante, [g(0, 'nunca'), g(1, 'desistas')], W, H, face);
  assert.deepEqual(gig.back.map((c) => c.text), ['NUNCA', 'DESISTAS']);
  assert.equal(gig.front.length, 0);
  const two = modelCaptions(BUILTIN_MODELS['duas-linhas'], [g(0, 'a', 'pobreza', 'é', 'coletiva')], W, H, face);
  assert.deepEqual(two.back.map((c) => c.text), ['A POBREZA', 'É COLETIVA']);
  assert.ok(two.back[0].y < two.back[1].y && two.back[0].size >= two.back[1].size);
});

test('fitSize: longer words smaller, capped by maxSize, inside the width', () => {
  assert.equal(fitSize('SIM', 'Inter Black', 0.85, 0.2, W, H), 0.2);
  const long = fitSize('EXTRAORDINARIAMENTE', 'Inter Black', 0.85, 0.2, W, H);
  assert.ok(long < 0.06 && long >= 0.05);
});

test('model store: saves, never overwrites a built-in, validates on read, deletes', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cm-')), 'caption-models.json');
  const store = createModelStore(file);
  const a = store.save('vitor', { ...BUILTIN_MODELS.vitor, label: 'Vitor dourado', back: { ...BUILTIN_MODELS.vitor.back, color: '#D4AF37' } });
  assert.equal(a.id, 'u-vitor-dourado');
  assert.equal(store.resolve('vitor').back.color, '#FFFFFF', 'built-in untouched');
  assert.equal(store.resolve(a.id).back.color, '#D4AF37');
  const b = store.save(null, { ...BUILTIN_MODELS.gigante, label: 'Vitor dourado' });
  assert.equal(b.id, 'u-vitor-dourado-2');
  assert.equal(store.list().filter((m) => !m.builtin).length, 2);
  fs.writeFileSync(file, JSON.stringify({ models: { 'u-bad': { kind: 'x' }, vitor: BUILTIN_MODELS.gigante, '../x': BUILTIN_MODELS.vitor, 'u-ok': BUILTIN_MODELS.vitor } }));
  assert.deepEqual(Object.keys(validateModelStore(JSON.parse(fs.readFileSync(file, 'utf8'))).models), ['u-ok']);
  assert.equal(store.delete('u-ok'), true);
  assert.equal(store.delete('vitor'), false);
  assert.throws(() => store.resolve('nada'), /desconhecido/);
});

test('duas-linhas: the two lines never overlap, even with the face high in the frame', () => {
  for (const face of [{ y: 0.3, h: 0.08 }, { y: 0.12, h: 0.09 }]) {
    const { back } = modelCaptions(BUILTIN_MODELS['duas-linhas'], [g(0, 'e', 'tu', 'mantens-te', 'ali')], W, H, face);
    const [a, b] = back;
    assert.ok(b.y - a.y >= (a.size + b.size) * 0.5, `face ${face.y}: ${a.y} / ${b.y}`);
    assert.ok(a.y >= a.size * 0.55 - 1e-9, 'top line inside the frame');
  }
});

test('editorial: words one by one in the serif, key moments as gold titles behind the head', async () => {
  const { modelCaptions, keyMoments, BUILTIN_MODELS, validateModel, groupingFor } = await import('../src/lib/capmodels.js');
  const g = (start, text, extra = {}) => ({ start, out: 1.2, text, words: text.split(' ').map((w, i) => ({ w, s: i * 0.3, e: i * 0.3 + 0.25 })), ...extra });
  const groups = [g(0, 'quanto lhe custa'), g(1.3, 'a casa parada'), g(2.6, 'e ninguém diz'), g(3.9, 'vale 300 mil?'), g(5.2, 'eu explico isso'), g(6.5, 'logo a seguir')];
  const m = validateModel(BUILTIN_MODELS.editorial);
  assert.equal(m.kind, 'editorial');
  assert.equal(m.every, 4);
  assert.equal(groupingFor(m).stripPunct, false);
  const keys = keyMoments(groups, 4, m.accent);
  assert.ok(keys.has(0), 'the hook is a key moment');
  assert.ok(keys.has(3), 'the block with a number and a question wins its run');
  const { back, front } = modelCaptions(m, groups, 1080, 1920, { y: 0.3, h: 0.07 }, { keywords: [2] });
  assert.equal(back.length, keys.size);
  assert.equal(back[0].style, 'editorial-titulo');
  assert.equal(back[0].keyword, 2, 'the AI keyword is used');
  assert.ok(back[0].y < 0.3, 'title above the head');
  const words = front.filter((c) => c.start >= 1.3 && c.start < 2.6);
  assert.deepEqual(words.map((c) => c.text), ['a', 'casa', 'parada']);
  assert.ok(words.every((c) => c.style === 'editorial-palavra' && c.out >= 0.18));
  assert.ok(!front.some((c) => c.start < 1.2), 'no serif words during a key moment');
});

test('editorial: a changed gold and fonts go into the overrides', async () => {
  const { modelCaptions, BUILTIN_MODELS } = await import('../src/lib/capmodels.js');
  const m = { ...BUILTIN_MODELS.editorial, accent: { color: '#FF0000', numbers: true, words: [] }, front: { ...BUILTIN_MODELS.editorial.front, font: 'Inter Bold' } };
  const groups = [{ start: 0, out: 1, text: 'olá mundo', words: [{ w: 'olá', s: 0, e: 0.4 }, { w: 'mundo', s: 0.5, e: 0.9 }] }, { start: 1, out: 1, text: 'tudo bem', words: [{ w: 'tudo', s: 0, e: 0.4 }, { w: 'bem', s: 0.5, e: 0.9 }] }];
  const { back, front } = modelCaptions(m, groups, 1080, 1920, null);
  assert.equal(back[0].override.keywordColor, '#FF0000');
  assert.equal(front[0].override.font, 'Inter Bold');
});

test('cinematico: few giant words behind the head, italic money words, no overlapping words in front', () => {
  const blocks = [g(0, 'posso', 'ser', 'honesto'), g(1.2, 'os', 'consultores', 'nunca'), g(2.4, 'mas', 'dinheiro', 'há'), g(3.6, 'quer', 'ter', 'retorno'), g(5.2, 'isso', 'é', 'tudo')];
  const { back: all, front } = modelCaptions(BUILTIN_MODELS.cinematico, blocks, W, H, face);
  const back = all.filter((c) => c.style === 'atras-grande');
  // One giant word every 2.5 s at most.
  for (let i = 1; i < back.length; i++) assert.ok(back[i].start - back[i - 1].start >= 2.5);
  assert.ok(back.length >= 2 && back.length <= 3);
  for (const c of back) {
    assert.equal(c.style, 'atras-grande');
    assert.ok(c.y < face.y, 'above the eyes');
    assert.ok(c.out <= 1.1);
  }
  // Money word in the italic, Title case; other giant words in capitals with the upright font.
  const money = back.find((c) => /retorno|dinheiro/i.test(c.text));
  assert.ok(money);
  assert.equal(money.override.font, 'Bodoni Old Money Italic');
  assert.match(money.text, /^[A-Z][a-zà-ú]+$/);
  assert.equal(back[0].text, back[0].text.toUpperCase());
  assert.equal(back[0].override.font, 'Bodoni Old Money');
  // A giant word is not repeated in front; front words never overlap and use Didact Gothic.
  const giants = back.map((c) => c.text.toLowerCase());
  assert.ok(front.every((c) => !giants.includes(c.text.toLowerCase())));
  // Around each giant word: words before it top left, words after it bottom right, held with it.
  const trio = all.filter((c) => c.style !== 'atras-grande');
  const big = back;
  assert.ok(trio.some((c) => c.x < 0.5 && c.y < big[0].y) && trio.some((c) => c.x > 0.5 && c.y > big[0].y));
  for (const c of trio) assert.ok(big.some((g) => Math.abs(c.start + c.out - (g.start + g.out)) < 1e-3));
  const fs2 = front.slice().sort((a, b) => a.start - b.start);
  for (let i = 1; i < fs2.length; i++) assert.ok(fs2[i - 1].start + fs2[i - 1].out <= fs2[i].start + 1e-6, `${fs2[i - 1].text} overlaps ${fs2[i].text}`);
  assert.ok(front.every((c) => c.override?.font === 'Didact Gothic'));
});

test('cinematico: words that start together share one caption', () => {
  const tight = { start: 0, in: 0, out: 1, text: 'é para tudo', words: [{ w: 'é', s: 0, e: 0.1 }, { w: 'para', s: 0.05, e: 0.3 }, { w: 'tudo', s: 0.4, e: 0.7 }] };
  const { back, front } = modelCaptions({ ...BUILTIN_MODELS.cinematico, every: 99 }, [tight], W, H, face);
  assert.ok([...back, ...front].some((c) => c.text === 'é para'));
});

test('cinematico-miami: giant capitals, money words in the accent colour, serif words in front', () => {
  const blocks = [g(0, 'posso', 'ser', 'honesto'), g(3, 'mas', 'dinheiro', 'há')];
  const { back: all, front } = modelCaptions(BUILTIN_MODELS['cinematico-miami'], blocks, W, H, face);
  const back = all.filter((c) => c.style === 'atras-grande');
  assert.deepEqual(back.map((c) => c.text), ['HONESTO', 'DINHEIRO']);
  assert.equal(back[1].override.color, '#2BD52B');
  assert.equal(back[0].override.color, undefined);
  assert.ok(back.every((c) => c.override.font === 'Inter Black'));
  assert.ok(front.every((c) => c.override?.font === 'Cormorant Garamond Medium'));
});

test('cinematico: every spoken word is on screen, also with many words around the giant one', () => {
  const say = (start, text, step) => {
    const ws = text.split(' ').map((w, i) => ({ w, s: +(i * step).toFixed(3), e: +((i + 1) * step).toFixed(3) }));
    return { start, in: 0, out: ws.at(-1).e, text, words: ws };
  };
  const text = ['tem uma casa para arrendar em benfica', 'pode n\u00e3o pagar um euro de irs sobre as rendas'];
  const blocks = [say(0, text[0], 0.18), say(1.9, text[1], 0.2)];
  const { back, front } = modelCaptions({ ...BUILTIN_MODELS.cinematico, every: 1.5 }, blocks, W, H, face, { keywords: [4, 4] });
  const shown = [...back, ...front].flatMap((c) => c.text.toLowerCase().split(' ')).sort();
  assert.deepEqual(shown, text.join(' ').split(' ').sort());
});
