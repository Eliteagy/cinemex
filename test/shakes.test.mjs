// Camera shakes (src/lib/shakes.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHAKE_IDS, SHAKES, shakeAt, shakeKeyframes } from '../src/lib/shakes.js';

test('14 shakes, each moving at the hit and still at the end', () => {
  assert.equal(SHAKE_IDS.length, 14);
  for (const id of SHAKE_IDS) {
    const mid = shakeAt(id, Math.min(0.05, SHAKES[id].dur / 4));
    assert.ok(Math.abs(mid.x) + Math.abs(mid.y) + Math.abs(mid.rot) + mid.zoom > 0, id);
    assert.deepEqual(shakeAt(id, SHAKES[id].dur + 0.01), { x: 0, y: 0, rot: 0, zoom: 0 });
  }
});

test('enough zoom to hide the edges while panning', () => {
  for (const id of SHAKE_IDS) for (let t = 0; t < SHAKES[id].dur; t += 0.02) {
    const s = shakeAt(id, t);
    assert.ok(s.zoom >= 2 * Math.max(Math.abs(s.x), Math.abs(s.y)) - 1e-9, `${id} @ ${t}`);
  }
});

test('keyframes ride on the clip and give its own value back after the shake', () => {
  const clip = { id: 'c', start: 0, in: 0, out: 5, keyframes: { zoom: [{ t: 0, v: 1.2 }, { t: 4, v: 1.4 }] } };
  const k = shakeKeyframes(clip, 'impacto', 0, 30);
  const last = k.zoom.filter((x) => x.t <= SHAKES.impacto.dur + 1e-6).at(-1);
  assert.ok(last.v >= 1.2 && last.v < 1.22, `back on the clip zoom (${last.v})`);
  assert.ok(k.zoom.some((x) => x.t === 4 && x.v === 1.4), 'later keys kept');
  assert.ok(k.x.length > 5 && k.rotate.length > 5);
});
