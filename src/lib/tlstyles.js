// Timeline styles: the same project edited the way After Effects, DaVinci Resolve, Premiere Pro or
// CapCut edit it. The project format does not change; only the view, the gestures and the keys do.
// This file holds the pure edit rules the styles need (no React, no store), so they can be tested:
//   - edit points (Premiere's Up/Down, Q/W ripple trims),
//   - CapCut's magnetic main track (no gaps, overlays follow the main clip they sit on),
//   - After Effects layers (one row per clip, moved up and down between video tracks).
// Times are timeline seconds, rounded like the rest of the app (r3). Locked tracks are never changed.

export const TL_STYLES = ['davinci', 'premiere', 'ae', 'capcut'];
export const TL_STYLE_NAMES = { ae: 'After Effects', davinci: 'DaVinci', premiere: 'Premiere', capcut: 'CapCut' };
/** Order of the switch on screen (as in the approved mock). */
export const TL_STYLE_ORDER = ['ae', 'davinci', 'premiere', 'capcut'];

const r3 = (n) => Math.round(n * 1000) / 1000;
const speedOf = (c) => Math.max(0.25, Math.min(4, c.speed ?? 1));
const clipDur = (c) => Math.max(0, (c.out - c.in) / speedOf(c));
const clipEnd = (c) => c.start + clipDur(c);
const isText = (c) => typeof c.text === 'string' || Boolean(c.graphic);

export const isTlStyle = (s) => TL_STYLES.includes(s);

// ------------------------------------------------------------------ edit points

/** Every clip start and end on the unlocked tracks (and 0), sorted, without repeats. */
export function editPoints(p) {
  const out = new Set([0]);
  for (const t of p.tracks) if (!t.locked) for (const c of t.clips) (out.add(r3(c.start)), out.add(r3(clipEnd(c))));
  return [...out].sort((a, b) => a - b);
}
/** The edit point before t (Premiere Up arrow, Q), or 0. */
export function prevEdit(p, t) {
  const pts = editPoints(p).filter((x) => x < t - 1e-3);
  return pts.length ? pts[pts.length - 1] : 0;
}
/** The edit point after t (Premiere Down arrow, W), or null at the end. */
export function nextEdit(p, t) {
  return editPoints(p).find((x) => x > t + 1e-3) ?? null;
}

// ------------------------------------------------------------------ CapCut: magnetic main track

/** The main track: the bottom video track that holds footage (not only texts); else the bottom video track. */
export function mainTrack(p) {
  const video = p.tracks.filter((t) => t.kind === 'video');
  return video.find((t) => t.clips.some((c) => !isText(c))) ?? video[0] ?? null;
}

/**
 * Closes every gap on the main track (clips back to back from 0, sorted by start) and moves what sits
 * on top of a main clip by the same amount: texts, stickers, B-roll and sounds whose start falls inside
 * that clip. Linked sounds are left to links.js (the store keeps them in step). Returns how many clips moved.
 */
export function magnetize(p) {
  const main = mainTrack(p);
  if (!main || main.locked) return 0;
  const clips = [...main.clips].sort((a, b) => a.start - b.start);
  const shifts = [];
  let cursor = 0;
  let moved = 0;
  for (const c of clips) {
    const d = r3(cursor - c.start);
    if (Math.abs(d) > 1e-3) {
      shifts.push({ from: c.start, to: clipEnd(c), d, link: c.link });
      c.start = r3(cursor);
      moved++;
    }
    cursor = r3(c.start + clipDur(c));
  }
  main.clips.sort((a, b) => a.start - b.start);
  if (!shifts.length) return 0;
  const mainLinks = new Set(main.clips.map((c) => c.link).filter(Boolean));
  for (const t of p.tracks) {
    if (t === main || t.locked) continue;
    for (const c of t.clips) {
      if (c.link && mainLinks.has(c.link)) continue;
      const s = shifts.find((x) => c.start >= x.from - 1e-3 && c.start < x.to - 1e-3);
      if (!s) continue;
      c.start = r3(Math.max(0, c.start + s.d));
      moved++;
    }
    t.clips.sort((a, b) => a.start - b.start);
  }
  return moved;
}

/** True when the main track has a gap or an overlap (turning CapCut on asks before closing them). */
export function hasGaps(p) {
  const main = mainTrack(p);
  if (!main) return false;
  let cursor = 0;
  for (const c of [...main.clips].sort((a, b) => a.start - b.start)) {
    if (Math.abs(c.start - cursor) > 1e-3) return true;
    cursor = clipEnd(c);
  }
  return false;
}

// ------------------------------------------------------------------ After Effects: layers

/**
 * Layers as After Effects lists them: one row per clip, the top of the picture first (video tracks
 * from the top one down, later clips first inside a track), then the sounds.
 */
export function aeLayers(p) {
  const video = p.tracks.map((t, i) => ({ t, i })).filter((x) => x.t.kind === 'video').sort((a, b) => b.i - a.i);
  const audio = p.tracks.filter((t) => t.kind === 'audio' && !t.of);
  const rows = [];
  for (const { t } of video) for (const c of [...t.clips].sort((a, b) => b.start - a.start)) rows.push({ clip: c, track: t });
  for (const t of audio) for (const c of [...t.clips].sort((a, b) => a.start - b.start)) rows.push({ clip: c, track: t });
  return rows.map((r, i) => ({ ...r, n: i + 1 }));
}

/**
 * Moves a layer one place up (to the front) or down among the video tracks, like Ctrl+] / Ctrl+[.
 * The clip keeps its time; it goes to the next video track where it does not overlap anything.
 * `makeTrack()` gives a new empty video track on top when there is none free above.
 * Returns the id of the track it went to, or null when it could not move.
 */
export function moveLayer(p, id, dir, makeTrack) {
  const from = p.tracks.find((t) => t.clips.some((c) => c.id === id));
  if (!from || from.kind !== 'video') return null;
  if (from.locked) throw new Error(`A pista ${from.name} está bloqueada`);
  const c = from.clips.find((x) => x.id === id);
  const s = c.start;
  const e = clipEnd(c);
  const video = p.tracks.filter((t) => t.kind === 'video');
  const at = video.indexOf(from);
  const free = (t) => !t.locked && t.clips.every((x) => x.id === id || clipEnd(x) <= s + 1e-3 || x.start >= e - 1e-3);
  let to = null;
  if (dir === 'up') {
    for (let i = at + 1; i < video.length && !to; i++) if (free(video[i])) to = video[i];
    if (!to && makeTrack) to = makeTrack();
  } else for (let i = at - 1; i >= 0 && !to; i--) if (free(video[i])) to = video[i];
  if (!to || to === from) return null;
  from.clips.splice(from.clips.indexOf(c), 1);
  to.clips.push(c);
  to.clips.sort((a, b) => a.start - b.start);
  return to.id;
}

/** Keyframe times of a clip on the timeline (start + local t), sorted, without repeats. */
export function keyTimes(c, props) {
  const out = new Set();
  for (const [k, list] of Object.entries(c.keyframes ?? {})) if (!props || props.includes(k)) for (const kf of list ?? []) out.add(r3(c.start + kf.t));
  return [...out].sort((a, b) => a - b);
}
/** The keyframe time before / after t among the given clips (After Effects J / K), or null. */
export function stepKey(clips, t, dir) {
  const all = clips.flatMap((c) => keyTimes(c));
  if (dir < 0) return all.filter((x) => x < t - 1e-3).sort((a, b) => b - a)[0] ?? null;
  return all.filter((x) => x > t + 1e-3).sort((a, b) => a - b)[0] ?? null;
}
