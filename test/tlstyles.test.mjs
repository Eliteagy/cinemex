// Timeline styles (src/lib/tlstyles.js): edit points, CapCut's magnetic main track, After Effects layers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aeLayers, editPoints, hasGaps, keyTimes, magnetize, mainTrack, moveLayer, nextEdit, prevEdit, stepKey } from '../src/lib/tlstyles.js';

const project = () => ({
  media: [{ id: 'a', kind: 'video', duration: 30 }],
  tracks: [
    {
      id: 'v1',
      kind: 'video',
      name: 'V1',
      clips: [
        { id: 'c1', mediaId: 'a', start: 0, in: 0, out: 3 },
        { id: 'c2', mediaId: 'a', start: 5, in: 3, out: 7, link: 'L2' },
        { id: 'c3', mediaId: 'a', start: 10, in: 7, out: 9 },
      ],
    },
    { id: 'v2', kind: 'video', name: 'Legendas', clips: [{ id: 't1', start: 5.5, in: 0, out: 1, text: 'Olá' }, { id: 't2', start: 10.2, in: 0, out: 1, text: 'fim' }] },
    { id: 'a1', kind: 'audio', name: 'Música', clips: [{ id: 'm1', mediaId: 'a', start: 0, in: 0, out: 12 }] },
    { id: 'a2', kind: 'audio', name: 'Voz', of: 'v1', clips: [{ id: 's2', mediaId: 'a', start: 5, in: 3, out: 7, link: 'L2' }] },
  ],
});
const clip = (p, id) => p.tracks.flatMap((t) => t.clips).find((c) => c.id === id);

test('edit points: previous and next cut from the playhead', () => {
  const p = project();
  assert.deepEqual(editPoints(p).slice(0, 5), [0, 3, 5, 5.5, 6.5]);
  assert.equal(prevEdit(p, 5.2), 5);
  assert.equal(prevEdit(p, 5), 3);
  assert.equal(nextEdit(p, 5), 5.5);
  assert.equal(nextEdit(p, 12), null);
  assert.equal(prevEdit(p, 0), 0);
});

test('locked tracks give no edit points', () => {
  const p = project();
  p.tracks[1].locked = true;
  assert.ok(!editPoints(p).includes(5.5));
});

test('main track is the bottom video track with footage', () => {
  const p = project();
  assert.equal(mainTrack(p).id, 'v1');
  p.tracks[0].clips = [];
  assert.equal(mainTrack(p).id, 'v1', 'no footage anywhere: the bottom video track');
});

test('magnetize closes the gaps and moves what sits on each clip', () => {
  const p = project();
  assert.equal(hasGaps(p), true);
  const n = magnetize(p);
  assert.ok(n > 0);
  assert.deepEqual(p.tracks[0].clips.map((c) => c.start), [0, 3, 7]);
  // The caption on c2 (5.5) moves by c2's shift (-2); the one on c3 (10.2) by c3's (-3).
  assert.equal(clip(p, 't1').start, 3.5);
  assert.equal(clip(p, 't2').start, 7.2);
  // The music starts inside c1, which did not move.
  assert.equal(clip(p, 'm1').start, 0);
  // The linked sound is left to links.js (the store keeps it in step).
  assert.equal(clip(p, 's2').start, 5);
  assert.equal(hasGaps(p), false);
  assert.equal(magnetize(p), 0, 'nothing more to close');
});

test('magnetize also removes overlaps on the main track', () => {
  const p = project();
  p.tracks[0].clips[1].start = 2;
  magnetize(p);
  assert.deepEqual(p.tracks[0].clips.map((c) => c.start), [0, 3, 7]);
});

test('magnetize leaves a locked main track alone', () => {
  const p = project();
  p.tracks[0].locked = true;
  assert.equal(magnetize(p), 0);
  assert.equal(clip(p, 'c2').start, 5);
});

test('After Effects layers: front first, then sounds; numbered from 1', () => {
  const p = project();
  const rows = aeLayers(p);
  assert.deepEqual(rows.map((r) => r.clip.id), ['t2', 't1', 'c3', 'c2', 'c1', 'm1']);
  assert.deepEqual(rows.map((r) => r.n), [1, 2, 3, 4, 5, 6]);
  assert.ok(!rows.some((r) => r.clip.id === 's2'), 'the sound of a video clip is part of its layer');
});

test('moveLayer goes up to a free track, makes one on top when needed, and back down', () => {
  const p = project();
  let made = 0;
  const make = () => {
    const t = { id: `v${9 + made++}`, kind: 'video', name: 'V3', clips: [] };
    p.tracks.splice(2, 0, t);
    return t;
  };
  // c1 (0-3) fits on v2 (captions at 5.5 and 10.2).
  assert.equal(moveLayer(p, 'c1', 'up', make), 'v2');
  // Again up: no free video track above, a new one is made.
  assert.equal(moveLayer(p, 'c1', 'up', make), 'v9');
  assert.equal(made, 1);
  assert.equal(moveLayer(p, 'c1', 'down'), 'v2');
  // c2 (5-9) overlaps t1 on v2, and v9 is free: it jumps over v2.
  assert.equal(moveLayer(p, 'c2', 'up', make), 'v9');
  assert.equal(moveLayer(p, 'm1', 'up', make), null, 'sounds are not video layers');
});

test('moveLayer refuses a locked track', () => {
  const p = project();
  p.tracks[0].locked = true;
  assert.throws(() => moveLayer(p, 'c1', 'up', () => null), /bloqueada/);
});

test('keyframe times and J / K stepping', () => {
  const c = { id: 'k', start: 2, in: 0, out: 5, keyframes: { px: [{ t: 0, v: 0 }, { t: 1, v: 0.2 }], opacity: [{ t: 3, v: 0 }] } };
  assert.deepEqual(keyTimes(c), [2, 3, 5]);
  assert.deepEqual(keyTimes(c, ['opacity']), [5]);
  assert.equal(stepKey([c], 3, 1), 5);
  assert.equal(stepKey([c], 3, -1), 2);
  assert.equal(stepKey([c], 5, 1), null);
});
