// "Prender ao cenário" (src/lib/trackrange.js): the picture under a motion and the pin keyframes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { underProject, pinKeyframes } from '../src/lib/trackrange.js';

const project = {
  name: 'p',
  canvas: { w: 1080, h: 1920, fps: 30, preset: '9:16' },
  media: [{ id: 'm1', path: 'a.mp4' }],
  tracks: [
    { id: 'v1', kind: 'video', name: 'V1', clips: [
      { id: 'a', mediaId: 'm1', start: 0, in: 10, out: 14, keyframes: { zoom: [{ t: 1, v: 1 }, { t: 3, v: 1.2 }] } },
      { id: 'b', mediaId: 'm1', start: 4, in: 20, out: 24 },
    ] },
    { id: 't1', kind: 'video', name: 'Legendas', clips: [{ id: 'cap', text: 'olá', start: 2, in: 0, out: 1 }] },
    { id: 'v2', kind: 'video', name: 'Motion', clips: [{ id: 'mo', mediaId: 'm2', start: 2, in: 0, out: 3, motion: { tpl: 'neon', props: {}, dur: 3 } }] },
    { id: 'a1', kind: 'audio', name: 'A1', clips: [{ id: 'au', mediaId: 'm1', start: 0, in: 0, out: 8 }] },
  ],
};

test('underProject keeps only the picture under the motion, cut to its span and shifted to 0', () => {
  const { project: sub, t0, t1 } = underProject(project, 'mo');
  assert.equal(t0, 2);
  assert.equal(t1, 5);
  assert.equal(sub.tracks.length, 1);
  const [a, b] = sub.tracks[0].clips;
  assert.deepEqual([a.start, a.in, a.out], [0, 12, 14]);
  assert.deepEqual(a.keyframes.zoom.map((k) => k.t), [-1, 1]);
  assert.deepEqual([b.start, b.in, b.out], [2, 20, 21]);
});

test('underProject refuses a clip with nothing under it', () => {
  assert.throws(() => underProject({ ...project, tracks: [project.tracks[2]] }, 'mo'));
});

test('pinKeyframes: offsets keep the pin point on the path, scaling around the centre', () => {
  const k = pinKeyframes([{ t: 0, x: 0.5, y: 0.4, s: 1 }, { t: 1, x: 0.4, y: 0.4, s: 2 }], 0.5, 0.4, { smooth: 0 });
  assert.deepEqual(k.px.map((x) => x.v), [0, -0.1]);
  // y: 0.4 - 0.5 - 2 * (0.4 - 0.5) = 0.1
  assert.deepEqual(k.py.map((x) => x.v), [0, 0.1]);
  assert.deepEqual(k.scale.map((x) => x.v), [1, 2]);
  assert.equal(pinKeyframes([{ t: 0, x: 0.5, y: 0.5, s: 1 }], 0.5, 0.5, { scale: false }).scale, undefined);
});
