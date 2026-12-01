// "Prender ao cenário" (Motion page): the picture under a motion clip as its own small project (so it
// can be rendered and tracked in canvas coordinates, with every framing, zoom and grade applied), and
// the tracked path turned into the motion clip's keyframes.

const r4 = (n) => Math.round(n * 10000) / 10000;
const speedOf = (c) => (c.speed && c.speed > 0 ? c.speed : 1);
const dur = (c) => (c.out - c.in) / speedOf(c);
const isText = (c) => typeof c.text === 'string' && !c.mediaId;

/**
 * The video tracks under (drawn before) the motion clip's track, cut to the motion clip's time span
 * and shifted to start at 0. Text, captions, graphics and audio are left out.
 * Returns { project, t0, t1 } or throws when there is nothing under the clip.
 */
export function underProject(project, clipId) {
  const ti = project.tracks.findIndex((t) => t.clips.some((c) => c.id === clipId));
  if (ti < 0) throw new Error('Clip desconhecido');
  const clip = project.tracks[ti].clips.find((c) => c.id === clipId);
  const t0 = clip.start;
  const t1 = clip.start + dur(clip);
  const tracks = [];
  for (let i = 0; i < ti; i++) {
    const t = project.tracks[i];
    if (t.kind !== 'video' || t.hidden) continue;
    const clips = [];
    for (const c of t.clips) {
      if (isText(c) || c.motion) continue;
      const s = c.start;
      const e = s + dur(c);
      if (e <= t0 + 1e-3 || s >= t1 - 1e-3) continue;
      const k = JSON.parse(JSON.stringify(c));
      const sp = speedOf(c);
      const cutIn = Math.max(0, t0 - s);
      const cutOut = Math.max(0, e - t1);
      k.in = r4(c.in + cutIn * sp);
      k.out = r4(c.out - cutOut * sp);
      k.start = r4(Math.max(0, s - t0));
      // Keyframe times are from the clip start: they move back by what was cut at the head.
      if (cutIn > 0 && k.keyframes) for (const list of Object.values(k.keyframes)) for (const key of list) key.t = r4(key.t - cutIn);
      if (cutIn > 0) delete k.transitionIn;
      if (cutOut > 0) delete k.transitionOut;
      delete k.remap;
      clips.push(k);
    }
    if (clips.length) tracks.push({ ...t, clips, front: false });
  }
  if (!tracks.length) throw new Error('Não há vídeo por baixo deste motion para seguir.');
  const out = { ...project, name: `${project.name} (seguir)`, tracks, markers: [], audio: undefined, master: undefined };
  delete out.captionStyle;
  return { project: out, t0, t1 };
}

/**
 * Keyframes that keep the motion's point (x0, y0, frame fractions) on the tracked path.
 * The clip scales around the frame centre and then moves by (px, py) of the frame, so
 * offset = P(t) - C - s * (p0 - C).
 * keys: [{ t, x, y, s }] from engine/track.py (t from the start of the motion clip).
 */
export function pinKeyframes(raw, x0, y0, { scale = true, smooth = 2 } = {}) {
  // Light smoothing (centred moving average) so tracking noise does not shake the graphic.
  const keys = raw.map((k, i) => {
    if (i === 0 || i === raw.length - 1 || smooth <= 0) return k;
    const a = Math.max(0, i - smooth);
    const b = Math.min(raw.length - 1, i + smooth);
    const win = raw.slice(a, b + 1);
    const avg = (f) => win.reduce((s, x) => s + x[f], 0) / win.length;
    return { t: k.t, x: avg('x'), y: avg('y'), s: avg('s') };
  });
  const px = [];
  const py = [];
  const sc = [];
  for (const k of keys) {
    const s = scale ? k.s : 1;
    px.push({ t: r4(k.t), v: r4(k.x - 0.5 - s * (x0 - 0.5)), ease: 'linear' });
    py.push({ t: r4(k.t), v: r4(k.y - 0.5 - s * (y0 - 0.5)), ease: 'linear' });
    if (scale) sc.push({ t: r4(k.t), v: r4(s), ease: 'linear' });
  }
  return scale ? { px, py, scale: sc } : { px, py };
}
