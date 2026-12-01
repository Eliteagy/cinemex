// Motion page actions shared by the page and the MCP tools: render a motion (electron/motion.cjs)
// and put it on the timeline as a clip on the "Motion" track (or replace an existing motion clip).
import { useEditor } from './store';
import { importPaths, personMatte } from './actions';
import { end } from './lib/project';
import { COMMON, TEMPLATES, templateById } from '../motion/templates';
import { checkMotionCode, SCOPE_NAMES } from '../motion/custom';
import { pinKeyframes, underProject } from './lib/trackrange.js';
import type { Clip, MotionSpec } from './types';

const st = useEditor.getState;

/** Render engine chosen on the Motion page: Remotion (default) or raea (GPU, when installed). */
export function motionEngine(): 'remotion' | 'raea' {
  try {
    return localStorage.getItem('cinemex.motion.engine') === 'raea' ? 'raea' : 'remotion';
  } catch {
    return 'remotion';
  }
}

/** Checks a motion before rendering: known template, sane length, valid code for 'custom'. */
export function cleanSpec(spec: MotionSpec): MotionSpec {
  const t = templateById(spec.tpl);
  if (!t) throw new Error(`Modelo desconhecido: ${spec.tpl}. Usa list_motions.`);
  const dur = Math.min(120, Math.max(0.2, Number(spec.dur) || t.dur));
  const props = spec.props && typeof spec.props === 'object' ? { ...spec.props } : {};
  if (t.id === 'custom') {
    const bad = checkMotionCode(String(props.code ?? ''));
    if (bad) throw new Error(bad);
  }
  return { tpl: t.id, props, dur };
}

/** Renders the motion with the project's size (scene = with background, otherwise transparent). */
export async function renderMotion(spec: MotionSpec, scene = false) {
  const canvas = st().project.canvas;
  const t = templateById(spec.tpl)!;
  const props = { ...t.defaults, ...spec.props, bg: scene ? String(spec.props.bg || '#0B0B0D') : '' };
  return window.ec.renderMotion({ tpl: spec.tpl, props, w: canvas.w, h: canvas.h, fps: canvas.fps || 30, dur: spec.dur, engine: motionEngine() });
}

/** Renders and places the motion: replaces clipId's file, or adds it at `start` on the Motion track. */
export async function applyMotion(raw: MotionSpec, opts: { clipId?: string | null; start?: number; scene?: boolean } = {}): Promise<{ clipId: string; file: string }> {
  const spec = cleanSpec(raw);
  const out = await renderMotion(spec, opts.scene);
  const imp = await importPaths([out.file]);
  const m = imp.media[0] ?? st().project.media.find((x) => x.path === out.file);
  if (!m) throw new Error(imp.errors?.join(' · ') || 'Não consegui importar o motion.');
  const s = st();
  const old = opts.clipId ? s.project.tracks.flatMap((t) => t.clips).find((c) => c.id === opts.clipId) : null;
  if (old) {
    s.updateClip(old.id, { mediaId: m.id, in: 0, out: Math.min(m.duration, spec.dur), motion: spec });
    return { clipId: old.id, file: out.file };
  }
  const start = Math.max(0, opts.start ?? s.playhead);
  let track = s.project.tracks.find((t) => t.kind === 'video' && t.name === 'Motion');
  const busyAt = (t: { clips: Clip[] }) => t.clips.some((c) => c.start < start + spec.dur - 0.001 && end(c) > start + 0.001);
  if (!track || busyAt(track)) {
    const id = s.addTrack('video', track ? undefined : 'Motion');
    track = st().project.tracks.find((t) => t.id === id)!;
  }
  const id = st().addClip(m.id, { trackId: track.id, start, in: 0, out: Math.min(m.duration, spec.dur) });
  st().updateClip(id, { motion: spec, fit: 'fill' });
  return { clipId: id, file: out.file };
}

/** The library for list_motions: templates, their fields, and how to write a 'custom' motion. */
export function motionCatalogue() {
  return {
    templates: TEMPLATES.map((t) => ({ id: t.id, label: t.label, category: t.category, dur: t.dur, defaults: t.id === 'custom' ? { text: 'Olá' } : t.defaults, fields: t.fields.map((f) => ({ k: f.k, label: f.label, type: f.type, options: f.options?.map((o) => o[0]) })) })),
    common: COMMON.map((f) => ({ k: f.k, label: f.label, type: f.type, options: f.options?.map((o) => o[0]) })),
    custom: {
      how: "template 'custom' + code: function Motion(p) { ... } em JSX, sem imports. Tudo depende só do frame. Tamanhos em u = 1 % do lado menor (useUnit). Fundo transparente salvo p.bg. Proibido window, document, fetch, eval, Function, constructor, import, require.",
      scope: ['React', ...SCOPE_NAMES],
      kit: 'Stage({p: withBase(p)}) posiciona (p.x, p.y 0..1), escala e faz entrada/saída; useProgress(from, len, ease) 0..1; glass(u, cor) placa de vidro; metal(cor) texto metálico; rgba(hex, a); shade(hex, k).',
    },
  };
}

/**
 * "Prender ao cenário": the motion's point (its x, y) follows the picture under it, like a sign fixed
 * in the scene. The picture under the clip is rendered and tracked (electron main, engine/track.py);
 * the path becomes px / py / scale keyframes of the motion clip. Keep the motion inside one shot.
 */
export async function pinMotion(clipId: string, opts: { scale?: boolean } = {}) {
  const s = st();
  const clip = s.project.tracks.flatMap((t) => t.clips).find((c) => c.id === clipId);
  if (!clip?.motion) throw new Error('Escolhe um motion que já esteja na timeline.');
  const t = templateById(clip.motion.tpl);
  const x0 = Number(clip.motion.props.x ?? t?.defaults.x ?? 0.5);
  const y0 = Number(clip.motion.props.y ?? t?.defaults.y ?? 0.5);
  const { project } = underProject(s.project, clipId);
  s.setStatus('A seguir o cenário por baixo do motion…', true);
  const r = await window.ec.trackMotion(project, x0, y0);
  const keys = pinKeyframes(r.keys, x0, y0, { scale: opts.scale !== false });
  const rest = Object.fromEntries(Object.entries(clip.keyframes ?? {}).filter(([k]) => !['px', 'py', 'scale'].includes(k)));
  st().updateClip(clipId, { keyframes: { ...rest, ...keys } });
  st().setStatus(`Motion preso ao cenário (${r.keys.length} pontos). Vê no Editar.`);
  return { keys: r.keys.length };
}

/** Removes the pinning (the motion stays where it was drawn). */
export function unpinMotion(clipId: string) {
  const clip = st().project.tracks.flatMap((t) => t.clips).find((c) => c.id === clipId);
  if (!clip) return;
  const rest = Object.fromEntries(Object.entries(clip.keyframes ?? {}).filter(([k]) => !['px', 'py', 'scale'].includes(k)));
  st().updateClip(clipId, { keyframes: rest });
}

/** Video clips drawn under a motion clip during its time (tracks before it), with picture. */
function clipsUnder(clipId: string): Clip[] {
  const p = st().project;
  const ti = p.tracks.findIndex((t) => t.clips.some((c) => c.id === clipId));
  const clip = p.tracks[ti]?.clips.find((c) => c.id === clipId);
  if (!clip) return [];
  const s = clip.start;
  const e = clip.start + (clip.out - clip.in);
  return p.tracks
    .slice(0, Math.max(0, ti))
    .filter((t) => t.kind === 'video' && !t.hidden)
    .flatMap((t) => t.clips.filter((c) => c.mediaId && !c.motion && c.start < e - 1e-3 && c.start + (c.out - c.in) / (c.speed || 1) > s + 1e-3))
    .filter((c) => p.media.find((m) => m.id === c.mediaId)?.kind === 'video');
}

/**
 * "Atrás da pessoa": the person in the video under the motion is cut out (engine/matte.py) and drawn
 * again over the motions and captions ("front" person mask), so the motion passes behind them.
 * x, y: a point on the person (frame fractions), by default the centre of the frame.
 */
export async function motionBehindPerson(clipId: string, x = 0.5, y = 0.45) {
  const under = clipsUnder(clipId);
  if (!under.length) throw new Error('Não há vídeo com pessoa por baixo deste motion.');
  let made = 0;
  for (const c of under) {
    const fresh = st().project.tracks.flatMap((t) => t.clips).find((k) => k.id === c.id);
    if (fresh?.masks?.some((m) => m.shape === 'person' && m.mode === 'front' && m.matte)) continue;
    const id = st().addMask(c.id, 'person', 'front');
    await personMatte(c.id, id, x, y);
    made++;
  }
  st().setStatus(made ? 'O motion passa atrás da pessoa (e as legendas também).' : 'A pessoa já estava recortada: o motion passa atrás dela.');
  return { clips: under.length, cut: made };
}

/**
 * "Anel à volta da pessoa" (template anel3d): the far half of the ring behind the person, the near
 * half drawn again in front of them (a full-frame "front" mask on its clip puts it over the person).
 */
export async function ringAroundPerson(raw: MotionSpec, start = st().playhead) {
  const spec = cleanSpec({ ...raw, tpl: 'anel3d' });
  const back = await applyMotion({ ...spec, props: { ...spec.props, half: 'tras' } }, { start });
  const front = await applyMotion({ ...spec, props: { ...spec.props, half: 'frente' } }, { start });
  const m = st().addMask(front.clipId, 'rect', 'front');
  st().updateMask(front.clipId, m, { x: 0.5, y: 0.5, w: 1, h: 1, feather: 0 });
  await motionBehindPerson(back.clipId);
  st().setStatus('Anel à volta da pessoa: metade de trás atrás dela, metade da frente à frente.');
  return { back: back.clipId, front: front.clipId };
}

/** Default surface for "Colar a uma superfície": a wide quad in the middle of the frame. */
export const DEFAULT_QUAD: [number, number][] = [
  [0.22, 0.36],
  [0.78, 0.33],
  [0.8, 0.52],
  [0.2, 0.55],
];

/**
 * "Seguir a superfície": the marked quad (props.quad) is tracked as a plane in the picture under the
 * motion (engine/track.py --quad, homographies), the motion is rendered again in perspective
 * following it (props.warp). Keep the motion inside one shot.
 */
export async function glueMotion(clipId: string) {
  const s = st();
  const clip = s.project.tracks.flatMap((t) => t.clips).find((c) => c.id === clipId);
  if (!clip?.motion) throw new Error('Escolhe um motion que já esteja na timeline.');
  const quad = (clip.motion.props.quad as [number, number][] | undefined) ?? DEFAULT_QUAD;
  const { project } = underProject(s.project, clipId);
  s.setStatus('A seguir a superfície…', true);
  const r = await window.ec.trackMotion(project, 0.5, 0.5, quad);
  const warp = r.keys.filter((k) => Array.isArray(k.h) && k.h.length === 9).map((k) => ({ t: Math.round(k.t * 1000) / 1000, h: k.h!.map((v) => Math.round(v * 1e6) / 1e6) }));
  if (warp.length < 2) throw new Error('Não consegui seguir essa superfície (pouca textura?). Marca uma zona com mais detalhe.');
  const out = await applyMotion({ ...clip.motion, props: { ...clip.motion.props, quad, warp } }, { clipId });
  st().setStatus(`Colado à superfície (${warp.length} pontos). Vê no Editar.`);
  return { clipId: out.clipId, keys: warp.length };
}

/** Removes the perspective and the surface tracking (re-renders flat). */
export async function unglueMotion(clipId: string) {
  const clip = st().project.tracks.flatMap((t) => t.clips).find((c) => c.id === clipId);
  if (!clip?.motion) return;
  const props = { ...clip.motion.props };
  delete props.quad;
  delete props.warp;
  await applyMotion({ ...clip.motion, props }, { clipId });
}
