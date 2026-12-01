// Camera shakes at cuts (src/lib/shakes.js) on the selected clip, the clip under the playhead, or
// every cut of the main track. One undo step.
import { useEditor } from './store';
import { asOneStep } from './aiTools';
import { SHAKES, shakeKeyframes } from './lib/shakes.js';
import { mainTrack } from './lib/tlstyles.js';
import { end } from './lib/project';
import type { Clip } from './types';

const S = () => useEditor.getState();

export async function applyShake(id: string, opts: { clipId?: string; allCuts?: boolean; blur?: boolean } = {}) {
  if (!SHAKES[id]) throw new Error('Tremor desconhecido');
  const p = S().project;
  const fps = p.canvas.fps || 30;
  const main = mainTrack(p);
  let targets: Clip[] = [];
  if (opts.allCuts) {
    const clips = [...(main?.clips ?? [])].filter((c) => c.mediaId).sort((a, b) => a.start - b.start);
    targets = clips.filter((c, i) => i > 0 && Math.abs(end(clips[i - 1]!) - c.start) < 0.05);
  } else {
    const all = p.tracks.filter((t) => t.kind === 'video').flatMap((t) => t.clips);
    const pick = all.find((c) => c.id === (opts.clipId ?? S().selected) && c.mediaId) ?? main?.clips.find((c) => c.mediaId && S().playhead >= c.start && S().playhead < end(c));
    if (pick) targets = [pick];
  }
  if (!targets.length) throw new Error('Escolhe um clip de vídeo (o tremor entra no início dele, no corte).');
  await asOneStep(async () => {
    for (const c of targets) S().updateClip(c.id, { keyframes: shakeKeyframes(c, id, 0, fps), ...(opts.blur !== false ? { motionBlur: { shutter: 180, samples: 4 } } : {}) });
  });
  S().setStatus(`${SHAKES[id]!.label}: ${targets.length} ${targets.length === 1 ? 'corte' : 'cortes'} (Ctrl+Z desfaz)`);
  return { clips: targets.length };
}
