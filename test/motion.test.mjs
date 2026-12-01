// Motion page renderer: request validation (electron/motion.cjs). Rendering itself is checked by hand
// (it needs Chromium): see docs/design/motion-PLAN.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { clean, sourceHash } = require('../electron/motion.cjs');

test('clean keeps a valid request and makes sizes even', () => {
  const m = clean({ tpl: 'contador', props: { value: 1 }, w: 1081, h: 1919, fps: 30, dur: 3 });
  assert.equal(m.tpl, 'contador');
  assert.equal(m.w % 2, 0);
  assert.equal(m.h % 2, 0);
  assert.deepEqual(m.props, { value: 1 });
});

test('clean rejects odd template ids and clamps numbers', () => {
  assert.throws(() => clean({ tpl: '../x' }));
  assert.throws(() => clean({ tpl: 'a b' }));
  const m = clean({ tpl: 'titulo', w: 99999, h: -5, fps: 500, dur: 9999 });
  assert.equal(m.w, 3840);
  assert.equal(m.h, 64);
  assert.equal(m.fps, 60);
  assert.equal(m.dur, 120);
});

test('clean refuses huge props', () => {
  assert.throws(() => clean({ tpl: 'titulo', props: { t: 'x'.repeat(130000) } }));
});

test('sourceHash is stable', () => {
  assert.equal(sourceHash(), sourceHash());
});
