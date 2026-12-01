// Perspective for motions glued to a surface (idea from Eight Senses' tracked 3D text): a homography
// from the flat frame to a quad (the surface the Gui marked: 4 corners), times the tracked homography
// of each frame (engine/track.py --homography), drawn as a CSS matrix3d on the whole motion. Pure
// math, shared by the Player, the sandboxed preview and Remotion renders.

export type Mat3 = [number, number, number, number, number, number, number, number, number];
export type Quad = [[number, number], [number, number], [number, number], [number, number]];
/** Tracked homographies: H maps points of the first frame to frame t (both in frame fractions). */
export interface WarpKey {
  t: number;
  h: Mat3;
}

export const IDENT: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function mul(a: Mat3, b: Mat3): Mat3 {
  const r = new Array(9).fill(0) as number[];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) r[i * 3 + j]! += a[i * 3 + k]! * b[k * 3 + j]!;
  return r as Mat3;
}

/** Solves the 8x8 system for the homography taking 4 source points to 4 destination points. */
export function homography(src: Quad, dst: Quad): Mat3 {
  const A: number[][] = [];
  const b: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i]!;
    const [u, v] = dst[i]!;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  // Gaussian elimination with partial pivoting.
  const n = 8;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[p]![c]!)) p = r;
    [A[c], A[p]] = [A[p]!, A[c]!];
    [b[c], b[p]] = [b[p]!, b[c]!];
    const d = A[c]![c]! || 1e-12;
    for (let r = c + 1; r < n; r++) {
      const f = A[r]![c]! / d;
      for (let k = c; k < n; k++) A[r]![k]! -= f * A[c]![k]!;
      b[r]! -= f * b[c]!;
    }
  }
  const h = new Array(8).fill(0) as number[];
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r]!;
    for (let k = r + 1; k < n; k++) s -= A[r]![k]! * h[k]!;
    h[r] = s / (A[r]![r]! || 1e-12);
  }
  return [h[0]!, h[1]!, h[2]!, h[3]!, h[4]!, h[5]!, h[6]!, h[7]!, 1];
}

export function apply(h: Mat3, x: number, y: number): [number, number] {
  const w = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
}

/** The tracked homography at time t (keys linearly blended, then normalised). */
export function warpAt(keys: WarpKey[] | undefined, t: number): Mat3 {
  if (!keys?.length) return IDENT;
  if (t <= keys[0]!.t) return keys[0]!.h;
  for (let i = 1; i < keys.length; i++) {
    const b = keys[i]!;
    if (t <= b.t) {
      const a = keys[i - 1]!;
      const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
      return a.h.map((v, k) => v + (b.h[k]! - v) * u) as Mat3;
    }
  }
  return keys[keys.length - 1]!.h;
}

/**
 * The whole motion's transform at time t, in pixels: the flat frame (0..W, 0..H) into the marked
 * quad, then the tracked move. Returns a CSS matrix3d (transform-origin 0 0) or null when flat.
 */
export function warpCss(W: number, H: number, quad: Quad | undefined | null, keys: WarpKey[] | undefined, t: number): string | null {
  if (!quad && !keys?.length) return null;
  const toPx: Mat3 = [W, 0, 0, 0, H, 0, 0, 0, 1];
  const toFrac: Mat3 = [1 / W, 0, 0, 0, 1 / H, 0, 0, 0, 1];
  const unit: Quad = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const Q = quad ? homography(unit, quad) : IDENT;
  const M = mul(toPx, mul(warpAt(keys, t), mul(Q, toFrac)));
  const n = M.map((v) => v / M[8]) as Mat3;
  // CSS matrix3d is column-major 4x4: [a b 0 c; d e 0 f; 0 0 1 0; g h 0 i]
  const f = (v: number) => (Math.abs(v) < 1e-12 ? 0 : +v.toFixed(10));
  return `matrix3d(${f(n[0])},${f(n[3])},0,${f(n[6])},${f(n[1])},${f(n[4])},0,${f(n[7])},0,0,1,0,${f(n[2])},${f(n[5])},0,${f(n[8])})`;
}
