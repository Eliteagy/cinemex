// Speech mistakes, cut review and sync check (src/lib/mistakes.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { token, findMistakes, mergeCuts, cutSeconds, applyCuts, reviewCuts, cutsMarkdown, checkSync } from '../src/lib/mistakes.js';
import { rippleDeleteRange } from '../src/lib/edit.js';

/** Words from a sentence, 0.3 s each with 0.05 s gaps, starting at t. */
function say(text, t = 0, step = 0.35) {
  return text.split(' ').map((w, i) => ({ w, s: +(t + i * step).toFixed(3), e: +(t + i * step + 0.3).toFixed(3) }));
}

test('token keeps Portuguese accents and strips punctuation', () => {
  assert.equal(token('Não,'), 'não');
  assert.equal(token('«ação»'), 'ação');
  assert.equal(token('…é'), 'é');
});

test('stutter: cut the first word, keep the second', () => {
  const m = findMistakes(say('eu vou vou mostrar a casa'));
  const s = m.find((x) => x.type === 'stutter');
  assert.ok(s);
  assert.equal(s.recommend, 'cut');
  assert.equal(s.removes, 'vou');
  assert.deepEqual(s.cut, { start: 0.35, end: 0.7 });
});

test('emphasis ("não não", "muito, muito") is only proposed for review', () => {
  const a = findMistakes(say('isto não não é normal')).find((x) => x.type === 'stutter');
  assert.equal(a.recommend, 'review');
  const b = findMistakes(say('é muito, muito bonito')).find((x) => x.type === 'stutter');
  assert.equal(b.recommend, 'review');
});

test('accented stutter is found (Herk dropped accents)', () => {
  const s = findMistakes(say('a ação ação começa')).find((x) => x.type === 'stutter');
  assert.ok(s);
  assert.equal(s.removes, 'ação');
});

test('filler sound is cut on its own', () => {
  const f = findMistakes(say('a casa ãh tem piscina')).find((x) => x.type === 'filler');
  assert.ok(f);
  assert.equal(f.removes, 'ãh');
  assert.ok(f.cut.end <= 1.05);
});

test('retake: keep the later take', () => {
  const words = [...say('esta moradia tem quatro quartos enormes com vista mar', 0), ...say('esta moradia tem quatro quartos enormes com vista para o mar', 5)];
  const r = findMistakes(words).find((x) => x.type === 'retake' || x.type === 'false_start');
  assert.ok(r);
  assert.equal(r.recommend, 'cut');
  assert.deepEqual(r.cut, { start: 0, end: 5 });
});

test('false start: short first take with the same opening', () => {
  const words = [...say('o preço desta casa', 0), ...say('o preço desta casa surpreende toda a gente em Lisboa', 3)];
  const r = findMistakes(words).find((x) => x.type === 'false_start');
  assert.ok(r);
});

test('clean speech gives no candidates', () => {
  assert.equal(findMistakes(say('bom dia hoje mostro uma moradia em Cascais')).length, 0);
  assert.deepEqual(findMistakes([]), []);
});

test('mergeCuts joins overlaps; cutSeconds sums', () => {
  assert.deepEqual(mergeCuts([{ start: 5, end: 6 }, { start: 1, end: 2 }, { start: 1.5, end: 3 }, { start: 4, end: 4 }]), [
    { start: 1, end: 3 },
    { start: 5, end: 6 },
  ]);
  assert.equal(cutSeconds([{ start: 1, end: 2 }, { start: 1.5, end: 3 }]), 2);
});

const project = () => ({
  canvas: { w: 1080, h: 1920 },
  media: [],
  markers: [],
  tracks: [
    { id: 'v1', kind: 'video', name: 'V1', clips: [{ id: 'a', mediaId: 'm', start: 0, in: 0, out: 10 }] },
    { id: 'tx', kind: 'video', name: 'Legendas', clips: [{ id: 't', text: 'Piscina', start: 6, in: 0, out: 1 }] },
  ],
});

test('applyCuts ripples from last to first on every track', () => {
  const p = project();
  const removed = applyCuts(p, [{ start: 1, end: 2 }, { start: 4, end: 5 }], (q, f, t) => rippleDeleteRange(q, f, t));
  assert.equal(removed, 2);
  const v = p.tracks[0].clips;
  assert.equal(v.length, 3);
  assert.equal(v.at(-1).start + (v.at(-1).out - v.at(-1).in), 8);
  assert.equal(p.tracks[1].clips[0].start, 4);
});

test('reviewCuts lists cuts with skipped seconds and words around', () => {
  const p = project();
  p.tracks[0].clips = [
    { id: 'a', mediaId: 'm', start: 0, in: 0, out: 3 },
    { id: 'b', mediaId: 'm', start: 3, in: 4.5, out: 8 },
    { id: 'c', mediaId: 'n', start: 6.5, in: 0, out: 2 },
  ];
  const words = say('a casa tem vista mar e piscina', 2);
  const list = reviewCuts(p, words);
  assert.equal(list.length, 2);
  assert.equal(list[0].kind, 'corte');
  assert.equal(list[0].skipped, 1.5);
  assert.equal(list[1].kind, 'troca de plano');
  assert.match(list[0].before, /casa/);
  assert.match(cutsMarkdown(list), /1,5|1\.50 s tirados/);
});

test('checkSync: graphic too early is flagged with a fix 0.5 s before the word', () => {
  const p = project();
  p.tracks[1].clips[0] = { id: 't', text: 'Piscina', start: 2, in: 0, out: 1 };
  const words = say('e tem uma piscina', 3);
  const g = checkSync(p, words).graphics[0]; // "piscina" said at 4.05, graphic at 2 -> 2.05 s early
  assert.equal(g.guessed, true);
  assert.equal(g.ok, false);
  assert.equal(g.fix, 3.55);
  p.tracks[1].clips[0].start = 3.6;
  assert.equal(checkSync(p, words).graphics[0].ok, true);
});

test('checkSync: explicit anchor too late, and cuts off the beat', () => {
  const p = project();
  p.tracks[1].clips[0] = { id: 't', text: 'T3', anchor: 'Vista', start: 5, in: 0, out: 1 };
  p.tracks[0].clips = [
    { id: 'a', mediaId: 'm', start: 0, in: 0, out: 2 },
    { id: 'b', mediaId: 'm', start: 2, in: 3, out: 6 },
  ];
  p.markers = [{ id: 'k1', t: 1.5, beat: true }, { id: 'k2', t: 2.04, beat: true }];
  const r = checkSync(p, say('com vista mar', 4));
  assert.equal(r.graphics[0].ok, false);
  assert.match(r.graphics[0].why, /depois/);
  assert.equal(r.cuts.length, 1);
  assert.equal(r.cuts[0].ok, true);
  p.markers = [{ id: 'k1', t: 1.5, beat: true }];
  assert.equal(checkSync(p, []).cuts[0].ok, false);
  assert.equal(checkSync(p, []).problems, 2); // off-beat cut + anchor never said
});

test('"um" is the Portuguese article, not a filler; "ah" is review only', () => {
  assert.equal(findMistakes(say('tenho um apartamento em Lisboa')).length, 0);
  const a = findMistakes(say('e depois ah mas não')).find((x) => x.type === 'filler');
  assert.equal(a.recommend, 'review');
});

test('a retake that would cut another retake\'s kept take is review only', () => {
  const words = [
    ...say('posso ser honesto sobre uma coisa importante hoje', 0),
    ...say('posso ser honesto sobre uma coisa importante agora', 4),
    ...say('dinheiro isso serve para anúncios vídeos fotografias', 8),
    ...say('dinheiro isso serve para anúncios vídeos fotografias tudo', 12),
  ];
  const list = findMistakes(words).filter((x) => x.type === 'retake' || x.type === 'false_start');
  const cuts = list.filter((x) => x.recommend === 'cut');
  for (const a of cuts) for (const b of cuts) if (a !== b) assert.ok(a.cut.end <= b.cut.start || b.cut.end <= a.cut.start);
});

test('a retake cutting more than 15 s is review only', () => {
  const words = [...say('esta casa tem jardim piscina garagem', 0), ...say('outra coisa qualquer completamente diferente aqui', 6), ...say('esta casa tem jardim piscina garagem', 20)];
  const r = findMistakes(words).find((x) => x.type === 'retake');
  assert.equal(r.recommend, 'review');
});
