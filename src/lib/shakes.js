// Camera shakes at a cut (idea from Eight Senses' Camera Shake presets): 14 shakes written as the
// clip's own keyframes (pan x/y, rotate, zoom), so the preview and the export draw the same thing,
// optionally with motion blur. Each shake rides on top of what the clip already does (its zoom,
// pan or punch-ins) and gives it back at the end. Plain ESM (tests, store, MCP).
import { propAt } from './anim.js';

/**
 * amp/ampY: pan amplitude (fraction of the frame), rot: degrees, zoom: extra zoom at the hit,
 * freq: Hz, decay: how fast it dies (1/s), dur: seconds. hits: extra hits (s after the first).
 * steps: stepped jumps (glitch) instead of a wave. drop: one-sided move (falls, then settles).
 */
export const SHAKES = {
  impacto: { label: 'Impacto', dur: 0.35, amp: 0.025, ampY: 0.02, rot: 1.5, zoom: 0.08, freq: 18, decay: 7 },
  impacto_forte: { label: 'Impacto forte', dur: 0.5, amp: 0.045, ampY: 0.035, rot: 3, zoom: 0.12, freq: 16, decay: 6 },
  batida_dupla: { label: 'Batida dupla', dur: 0.55, amp: 0.03, ampY: 0.025, rot: 1.5, zoom: 0.09, freq: 18, decay: 9, hits: [0.18] },
  terramoto: { label: 'Terramoto', dur: 1.0, amp: 0.02, ampY: 0.02, rot: 1, zoom: 0.06, freq: 12, decay: 2 },
  explosao: { label: 'Explosão', dur: 0.7, amp: 0.05, ampY: 0.05, rot: 4, zoom: 0.15, freq: 20, decay: 5 },
  chicote_h: { label: 'Chicote horizontal', dur: 0.3, amp: 0.06, ampY: 0, rot: 0, zoom: 0.06, freq: 6, decay: 8 },
  chicote_v: { label: 'Chicote vertical', dur: 0.3, amp: 0, ampY: 0.06, rot: 0, zoom: 0.06, freq: 6, decay: 8 },
  rotacao: { label: 'Rotação', dur: 0.4, amp: 0.01, ampY: 0.01, rot: 6, zoom: 0.1, freq: 8, decay: 6 },
  zoom_punch: { label: 'Zoom punch', dur: 0.35, amp: 0.01, ampY: 0.01, rot: 0.5, zoom: 0.18, freq: 10, decay: 8 },
  glitch: { label: 'Glitch', dur: 0.4, amp: 0.03, ampY: 0.015, rot: 0, zoom: 0.07, freq: 25, decay: 3, steps: true },
  queda: { label: 'Queda', dur: 0.45, amp: 0, ampY: 0.05, rot: 1, zoom: 0.08, freq: 5, decay: 6, drop: true },
  recuo: { label: 'Recuo', dur: 0.5, amp: 0.012, ampY: 0.012, rot: 0.6, zoom: 0.16, freq: 9, decay: 5, pull: true },
  vibracao: { label: 'Vibração', dur: 0.6, amp: 0.008, ampY: 0.008, rot: 0.3, zoom: 0.05, freq: 30, decay: 2 },
  mao: { label: 'Câmara na mão', dur: 2.0, amp: 0.006, ampY: 0.006, rot: 0.4, zoom: 0.04, freq: 1.5, decay: 0.3 },
};
export const SHAKE_IDS = Object.keys(SHAKES);

const r4 = (n) => Math.round(n * 10000) / 10000;
/** Deterministic phases per shake and axis (same picture every time). */
const phase = (id, k) => {
  let h = 2166136261;
  for (const ch of `${id}:${k}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) / 4294967296) * Math.PI * 2;
};

/** Offsets of a shake `t` seconds after it starts: { x, y, rot, zoom } (zoom = extra, 0 = none). */
export function shakeAt(id, t) {
  const S = SHAKES[id];
  if (!S || t < 0 || t > S.dur) return { x: 0, y: 0, rot: 0, zoom: 0 };
  const starts = [0, ...(S.hits || [])].filter((h) => h <= t);
  let x = 0;
  let y = 0;
  let rot = 0;
  let zoom = 0;
  for (const h of starts) {
    const u = t - h;
    const env = Math.exp(-S.decay * u) * (1 - u / (S.dur - h + 1e-6)) ** 0.5;
    const w = 2 * Math.PI * S.freq;
    const tq = S.steps ? Math.floor(u * S.freq) / S.freq : u;
    const wave = (k) => (S.steps ? Math.sin(phase(id, `${k}${Math.floor(u * S.freq)}`) * 7) : Math.sin(w * tq + phase(id, k)));
    x += S.amp * env * wave('x');
    y += S.ampY * env * (S.drop ? Math.abs(Math.sin(w * tq)) : wave('y'));
    rot += S.rot * env * wave('r');
    zoom = Math.max(zoom, S.zoom * env);
  }
  // Enough zoom to hide the frame's edges while it moves (pan both ways and rotation).
  const cover = 3.2 * Math.max(Math.abs(x), Math.abs(y)) + Math.abs(rot) * 0.035;
  return { x, y, rot, zoom: Math.max(zoom, cover) };
}

/**
 * The clip's keyframes with the shake starting at `at` (seconds from the clip start): inside the
 * shake, keys every 2 frames = what the clip does there + the shake; outside, untouched.
 */
export function shakeKeyframes(clip, id, at = 0, fps = 30) {
  const S = SHAKES[id];
  if (!S) throw new Error(`Tremor desconhecido: ${SHAKE_IDS.join(', ')}`);
  const end = at + S.dur;
  const step = 2 / Math.max(1, fps);
  const base = { x: 0, y: 0, rotate: 0, zoom: 1 };
  const out = { ...(clip.keyframes || {}) };
  for (const prop of ['x', 'y', 'rotate', 'zoom']) {
    const keep = (out[prop] || []).filter((k) => k.t < at - 1e-4 || k.t > end + 1e-4);
    const own = [];
    for (let t = at; t <= end + 1e-6; t += step) {
      const b = propAt(clip, prop, t, base[prop]);
      const s = shakeAt(id, t - at);
      const v = prop === 'zoom' ? b * (1 + s.zoom) * (S.pull ? 1 + S.zoom * Math.max(0, 1 - (t - at) / S.dur) : 1) : prop === 'rotate' ? b + s.rot : b + s[prop];
      own.push({ t: r4(t), v: r4(v), ease: S.steps ? 'hold' : 'linear' });
    }
    own.push({ t: r4(end), v: r4(propAt(clip, prop, end, base[prop])), ease: 'smooth' });
    // A key just before the shake keeps the clip's own value up to the cut.
    if (at > 0.01) own.unshift({ t: r4(Math.max(0, at - 0.01)), v: r4(propAt(clip, prop, at - 0.01, base[prop])), ease: 'linear' });
    out[prop] = [...keep, ...own].sort((a, b) => a.t - b.t);
  }
  return out;
}
