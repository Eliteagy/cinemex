// Perspective glue (motion/warp.ts), through Node's TypeScript stripping.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homography, apply, warpAt, warpCss, IDENT } from '../motion/warp.ts';

const close = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test('homography takes the 4 corners where they belong', () => {
  const src = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const dst = [[0.2, 0.3], [0.8, 0.25], [0.85, 0.6], [0.15, 0.65]];
  const h = homography(src, dst);
  src.forEach(([x, y], i) => {
    const [u, v] = apply(h, x, y);
    close(u, dst[i][0]);
    close(v, dst[i][1]);
  });
});

test('tracked keys are blended in time; flat motions get no transform', () => {
  const a = { t: 0, h: IDENT };
  const b = { t: 1, h: [1, 0, 0.2, 0, 1, 0, 0, 0, 1] };
  close(warpAt([a, b], 0.5)[2], 0.1);
  assert.equal(warpCss(1080, 1920, null, undefined, 0), null);
  assert.match(warpCss(1080, 1920, [[0.2, 0.3], [0.8, 0.3], [0.8, 0.6], [0.2, 0.6]], undefined, 0), /^matrix3d\(/);
});
