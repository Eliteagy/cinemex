// "Aplicar pacote" on the timeline: caption model (with the AI big word), effects from the library,
// then the edited-short touches (punch, SFX, music, B-roll, progress bar, CTA). One undo step.
import { mainTrack } from './lib/tlstyles.js';
import { end } from './lib/project';
import { useEditor } from './store';
import { applyCaptionModel, polishEdit } from './actions';
import { asOneStep } from './aiTools';
import { runRecipe } from './effectRecipes';
import type { EditPack } from './types';

const S = () => useEditor.getState();

/**
 * Estilo Miami: on the main track's straight cuts, every 4th cut gets a brightness flash and the
 * one two cuts later a whip (like the reference: ~1 in 4 cuts dressed, the rest plain cuts).
 */
export function cutTransitions(): number {
  const p = S().project;
  const main = mainTrack(p);
  if (!main) return 0;
  const clips = [...main.clips].filter((c) => c.mediaId).sort((a, b) => a.start - b.start);
  let n = 0;
  clips.forEach((c, i) => {
    if (i === 0 || c.transitionIn) return;
    const prev = clips[i - 1]!;
    if (Math.abs(end(prev) - c.start) > 0.05) return;
    const type = i % 4 === 1 ? 'bflash' : i % 4 === 3 ? 'whip' : null;
    if (!type) return;
    S().updateClip(c.id, { transitionIn: { type, d: type === 'bflash' ? 0.2 : 0.3 } });
    n++;
  });
  return n;
}

export async function applyEditPack(ref: string | EditPack, opts: { clipId?: string } = {}) {
  const pack = typeof ref === 'string' ? (await window.ec.listEditPacks()).find((p) => p.id === ref) : ref;
  if (!pack) throw new Error(`Pacote desconhecido: ${String(ref)}`);
  return asOneStep(async () => {
    S().setStatus(`Pacote «${pack.label}»: legendas…`, true);
    const caps = await applyCaptionModel(pack.captionModel, { clipId: opts.clipId, keywordAI: pack.keywordAI });
    const effects: string[] = [];
    if (pack.effects.length) {
      const lib = await window.ec.listEffects();
      for (const id of pack.effects) {
        const fx = lib.find((e) => e.id === id);
        if (!fx) continue;
        S().setStatus(`Pacote «${pack.label}»: efeito ${fx.name}…`, true);
        await runRecipe(fx, { clipId: opts.clipId });
        effects.push(fx.name);
      }
    }
    if (pack.cuts === 'flash-whip') {
      S().setStatus(`Pacote «${pack.label}»: flashes e whips nos cortes…`, true);
      cutTransitions();
    }
    S().setStatus(`Pacote «${pack.label}»: edição…`, true);
    const edit = await polishEdit({ punch: pack.punch > 0 ? pack.punch : false, sfx: pack.sfx, progress: pack.progress, cta: pack.cta || undefined, music: pack.music === 'off' ? false : pack.music, broll: pack.broll, clipId: opts.clipId });
    S().setStatus(`Pacote «${pack.label}» aplicado (Ctrl+Z desfaz tudo)`);
    return { pack: pack.label, captions: caps, effects, edit };
  });
}
