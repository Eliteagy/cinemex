// Viral check (src/lib/viral.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reelSummary, viralPrompt, cleanViral } from '../src/lib/viral.js';

const p = {
  canvas: { w: 1080, h: 1920 },
  tracks: [
    { id: 'v1', kind: 'video', name: 'V1', clips: [{ id: 'a', mediaId: 'm', start: 0, in: 0, out: 4 }, { id: 'b', mediaId: 'm', start: 4, in: 10, out: 12 }] },
    { id: 'tx', kind: 'video', name: 'Legendas', clips: [{ id: 'c', text: 'Olá  mundo', start: 0.5, in: 0, out: 1 }, { id: 'g', text: 'T3', graphic: { kind: 'label' }, start: 1, in: 0, out: 1 }] },
    { id: 'm1', kind: 'audio', name: 'Música', clips: [{ id: 'mu', mediaId: 'x', start: 0, in: 0, out: 6 }] },
  ],
};

test('summary: length, captions with times, cuts, graphics, music', () => {
  const s = reelSummary(p);
  assert.equal(s.length, 6);
  assert.deepEqual(s.captions, ['0.5s Olá mundo']);
  assert.deepEqual(s.cuts, [0, 4]);
  assert.equal(s.music, true);
  assert.match(viralPrompt(s, { niche: 'imobiliário' }), /imobiliário/);
});

test('clean report: clamps score and seconds, drops junk', () => {
  const r = cleanViral({ score: 140, swipe: { second: 99, why: 'x' }, hook: { verdict: '?', better: ['a', '', 'b'] }, fixes: [{ at: -3, fix: 'cortar' }, { fix: '' }] }, 6);
  assert.equal(r.score, 100);
  assert.equal(r.swipe.second, 6);
  assert.equal(r.hook.verdict, 'médio');
  assert.deepEqual(r.hook.better, ['a', 'b']);
  assert.deepEqual(r.fixes, [{ at: 0, fix: 'cortar' }]);
  assert.equal(cleanViral({}), null);
});
