// The mice of G1's team: where each one is, where it goes, and the moment it clicks. They are drawn inside
// Cinemex (components/TeamCursors.tsx); the user's own mouse stays free. Positions change every frame, so
// they live here and not in React state.
import { TEAM, type AgentId } from './lib/g1/team.js';
import { useEditor } from './store';

export type Spot = { x: number; y: number };
/** Where to go: read again every frame, because the timeline scrolls and clips move. null = not on screen. */
export type Finder = () => Spot | null;

export interface Mouse {
  x: number;
  y: number;
  seen: boolean;
  find: Finder | null;
  from: Spot;
  t0: number;
  ms: number;
  /** Time of the last click (ripple). */
  click: number;
  /** While something long runs: goes back and forth over this element. */
  sweep: (() => DOMRect | null) | null;
  phase: number;
}

const make = (i: number): Mouse => ({ x: 0, y: 0, seen: false, find: null, from: { x: 0, y: 0 }, t0: 0, ms: 0, click: 0, sweep: null, phase: i * 1.7 });
export const mice = Object.fromEntries(TEAM.map((a, i) => [a.id, make(i)])) as Record<AgentId, Mouse>;

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const inside = (p: Spot): Spot => ({ x: Math.max(8, Math.min(innerWidth - 30, p.x)), y: Math.max(8, Math.min(innerHeight - 30, p.y)) });

/** Position at time `now`, called once per frame. */
export function step(m: Mouse, now: number) {
  if (m.sweep) {
    const r = m.sweep();
    if (r) {
      // 7 s there and back.
      const k = (1 - Math.cos(((now - m.t0) / 3500) * Math.PI)) / 2;
      const to = inside({ x: r.left + 16 + k * Math.max(0, r.width - 40), y: r.top + r.height * 0.5 });
      const near = Math.min(1, (now - m.t0) / 700);
      m.x = m.from.x + (to.x - m.from.x) * ease(near);
      m.y = m.from.y + (to.y - m.from.y) * ease(near);
      return;
    }
  }
  const to = m.find?.();
  if (!to) return;
  const p = inside(to);
  const k = ease(Math.min(1, m.ms ? (now - m.t0) / m.ms : 1));
  const d = Math.hypot(p.x - m.from.x, p.y - m.from.y);
  // A slight arc, and a small sway while it stands, so it never looks frozen.
  const sway = k === 1 ? Math.sin(now / 900 + m.phase) * 2.5 : 0;
  m.x = m.from.x + (p.x - m.from.x) * k + sway;
  m.y = m.from.y + (p.y - m.from.y) * k - Math.sin(k * Math.PI) * d * 0.06 + sway * 0.6;
}

export function spawn(id: AgentId) {
  const b = document.querySelector('.g1-btn .g1-ball')?.getBoundingClientRect();
  const m = mice[id];
  const p = b ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : { x: innerWidth - 90, y: 30 };
  Object.assign(m, make(TEAM.findIndex((a) => a.id === id)), { x: p.x, y: p.y, from: p, seen: true, find: () => p });
}
export function hide(id: AgentId) {
  Object.assign(mice[id], { seen: false, sweep: null, find: null });
}

/** Moves the mouse there and clicks. Resolves on arrival (by the clock: also when the window is hidden). */
export async function go(id: AgentId, find: Finder, o: { click?: boolean; ms?: number } = {}) {
  const m = mice[id];
  const at = find();
  if (!at) return;
  const d = Math.hypot(at.x - m.x, at.y - m.y);
  const ms = o.ms ?? Math.max(220, Math.min(900, 220 + d * 0.75));
  Object.assign(m, { from: { x: m.x, y: m.y }, t0: performance.now(), ms, find, sweep: null });
  await wait(ms);
  if (o.click !== false) {
    m.click = performance.now();
    await wait(120);
  }
}
export function sweep(id: AgentId, box: () => DOMRect | null) {
  const m = mice[id];
  Object.assign(m, { from: { x: m.x, y: m.y }, t0: performance.now(), sweep: box });
}

/** The long work ended: the mouse stays where it is. */
export function rest(id: AgentId) {
  const m = mice[id];
  if (!m.sweep) return;
  const at = { x: m.x, y: m.y };
  Object.assign(m, { sweep: null, from: at, ms: 0, find: () => at });
}

// ------------------------------------------------------------------ places on screen
const rect = (sel: string) => document.querySelector(sel)?.getBoundingClientRect() ?? null;
const scroller = () => rect('.timeline .tl-scroll');
/** Keeps a point of the timeline inside its visible part. */
const shown = (x: number, y: number): Spot | null => {
  const b = scroller();
  return b && b.width ? { x: Math.max(b.left + 6, Math.min(b.right - 24, x)), y: Math.max(b.top + 6, Math.min(b.bottom - 14, y)) } : null;
};
const zoom = () => useEditor.getState().zoom;

export const place = {
  /** A moment on a track. */
  time: (track: string, t: number, up = 0.5): Finder => () => {
    const r = rect(`.lane[data-lane="${CSS.escape(track)}"]`);
    return r && shown(r.left + t * zoom(), r.top + r.height * up);
  },
  clip: (id: string, along = 0.5): Finder => () => {
    const r = rect(`[data-clip="${CSS.escape(id)}"]`);
    return r && shown(r.left + r.width * along, r.top + r.height * 0.55);
  },
  el: (sel: string, x = 0.5, y = 0.5): Finder => () => {
    const r = rect(sel);
    return r && r.width ? { x: r.left + r.width * x, y: r.top + r.height * y } : null;
  },
  /** Visible part of a track with content (for sweeps). */
  lane: (track: string, end: number) => () => {
    const r = rect(`.lane[data-lane="${CSS.escape(track)}"]`);
    const b = scroller();
    if (!r || !b) return null;
    const left = Math.max(b.left, r.left);
    return new DOMRect(left, r.top, Math.max(30, Math.min(b.right, r.left + end * zoom()) - left), r.height);
  },
  /** Screen box of a stretch of time over some tracks (for the red flash). */
  range: (tracks: string[], from: number, to: number): DOMRect | null => {
    const list = tracks.map((t) => rect(`.lane[data-lane="${CSS.escape(t)}"]`)).filter((r): r is DOMRect => Boolean(r));
    const b = scroller();
    if (!list.length || !b) return null;
    const left = Math.max(b.left, list[0]!.left + from * zoom());
    const right = Math.min(b.right, list[0]!.left + to * zoom());
    const top = Math.max(b.top, Math.min(...list.map((r) => r.top)));
    return right > left ? new DOMRect(left, top, Math.max(2, right - left), Math.min(b.bottom, Math.max(...list.map((r) => r.bottom))) - top) : null;
  },
};
