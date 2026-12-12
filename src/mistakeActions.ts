// Speech mistakes, cut review and sync check (Herk Edit Kit port, src/lib/mistakes.js) wired to the editor.
// Review-gated: finding never changes the timeline; only the cuts the Gui approves are applied.
import { useEditor } from './store';
import { autoCaptions, ensureTranscript } from './actions';
import { timelineWords } from './lib/autoedit.js';
import { checkSync, cutSeconds, cutsMarkdown, findMistakes, mainTrack, reviewCuts, type CutRange, type Mistake, type TimedWord } from './lib/mistakes.js';
import { textClips } from './lib/project';

const S = () => useEditor.getState();

/** Words spoken on the main picture track, in timeline seconds (transcribes what is missing first). */
export async function mainWords(): Promise<TimedWord[]> {
  const p0 = S().project;
  const t = mainTrack(p0);
  if (!t) throw new Error('Põe um clip de vídeo com fala na timeline');
  const ids = new Set(t.clips.map((c) => c.mediaId).filter(Boolean));
  for (const id of ids) {
    const m = S().project.media.find((x) => x.id === id);
    if (m?.hasAudio) await ensureTranscript(m);
  }
  const p = S().project;
  const main = new Set(mainTrack(p)?.clips.map((c) => c.id));
  return (timelineWords(p) as (TimedWord & { clip: string })[]).filter((w) => main.has(w.clip));
}

export async function findSpeechMistakes(): Promise<Mistake[]> {
  const words = await mainWords();
  if (!words.length) throw new Error('Não encontrei fala na pista principal');
  const list = findMistakes(words);
  const cut = list.filter((m) => m.recommend === 'cut');
  S().setStatus(list.length ? `${list.length} possíveis erros na fala (${cut.length} para cortar, ${cutSeconds(cut.map((m) => m.cut)).toFixed(1)} s)` : 'Não encontrei erros na fala');
  return list;
}

/** Ripple-delete the approved ranges; auto captions over the main track are remade afterwards. */
export async function applySpeechCuts(cuts: CutRange[]) {
  if (!cuts.length) throw new Error('Nenhum corte aprovado');
  const hadCaptions = textClips(S().project).some((c) => c.auto);
  const style = textClips(S().project).find((c) => c.auto)?.style ?? 'elite';
  const removed = S().applyMistakeCuts(cuts);
  if (hadCaptions) {
    S().replaceAutoCaptions(null, []);
    for (const c of mainTrack(S().project)?.clips ?? []) if (c.mediaId) await autoCaptions({ clipId: c.id, style });
  }
  S().setStatus(`${cuts.length} erros cortados: ${removed.toFixed(1)} s removidos${hadCaptions ? ' · legendas refeitas' : ''}`);
  return { cuts: cuts.length, removed, captions_redone: hadCaptions };
}

export async function reviewTimelineCuts() {
  let words: TimedWord[] = [];
  try {
    words = await mainWords();
  } catch {
    /* no speech: the list still has times */
  }
  return reviewCuts(S().project, words);
}

export async function saveCutReview() {
  const list = await reviewTimelineCuts();
  const name = `${S().project.name || 'projeto'} - revisão de cortes`;
  return window.ec.saveText(name, cutsMarkdown(list, `Revisão de cortes · ${S().project.name || 'projeto'}`), 'md');
}

/** Sync check; fix=true moves early/late graphics to 0.5 s before their word and snaps off-beat cuts. */
export async function syncCheck(fix = false) {
  let words: TimedWord[] = [];
  try {
    words = await mainWords();
  } catch {
    /* beats can still be checked */
  }
  let r = checkSync(S().project, words);
  if (fix && r.problems) {
    let moved = 0;
    for (const g of r.graphics) if (!g.ok && g.fix !== null) {
      S().moveClip(g.id, g.fix);
      moved++;
    }
    const snapped = r.cuts.some((c) => !c.ok) ? S().snapCutsToBeats(0.25) : 0;
    r = checkSync(S().project, words);
    S().setStatus(`Sincronização: ${moved} grafismos acertados, ${snapped} cortes na batida${r.problems ? ` · faltam ${r.problems}` : ''}`);
  } else S().setStatus(r.problems ? `Sincronização: ${r.problems} problemas` : 'Sincronização: tudo certo');
  return r;
}
