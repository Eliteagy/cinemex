// "Fazer vídeo": runs the stages of src/lib/pipelines.js with the editor's own tools. Each stage is one
// undo step; gates stop and wait for the Gui (approve / send back), paid stages go through cost control
// (electron/costs.cjs) and the run ends with the post-render review (electron/qc.cjs).
import { create } from 'zustand';
import { useEditor } from './store';
import { addMusicFile, autoCaptions, cutSilences, ensureTranscript, exportVideo, generateVoice, importPaths, placeAiVideo, polishEdit } from './actions';
import { dubCaptions, findHotclips, makeShorts, translateCaptions } from './aiActions';
import { applySpeechCuts, findSpeechMistakes } from './mistakeActions';
import { addHerkCard } from './cardActions';
import { asOneStep } from './aiTools';
import * as PL from './lib/pipelines.js';
import type { PipelineRun } from './lib/pipelines.js';
import { projectDuration, textClips } from './lib/project';
import type { AiVideoPlan, AiVideoResult, Hotclip } from './types';
import type { Mistake } from './lib/mistakes.js';

const S = () => useEditor.getState();
const KEY = 'cinemex.pipeline.run';

function load(): PipelineRun | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) || 'null');
    return r && PL.pipelineById(r.pipeline) ? r : null;
  } catch {
    return null;
  }
}

export const usePipeline = create<{ run: PipelineRun | null; busy: boolean }>(() => ({ run: load(), busy: false }));
const set = (run: PipelineRun | null) => {
  usePipeline.setState({ run });
  if (run) localStorage.setItem(KEY, JSON.stringify(run));
  else localStorage.removeItem(KEY);
};
const R = () => usePipeline.getState().run;

// ------------------------------------------------------------------ helpers
const speechVideo = () => {
  const p = S().project;
  return p.tracks
    .filter((t) => t.kind === 'video')
    .flatMap((t) => t.clips)
    .filter((c) => p.media.find((m) => m.id === c.mediaId && m.kind === 'video' && m.hasAudio))
    .sort((a, b) => b.out - b.in - (a.out - a.in))[0];
};

async function aiJson<T>(prompt: string): Promise<T> {
  const j = await window.ec.aiAsk(prompt, { model: 'sonnet' });
  return (typeof j === 'string' ? JSON.parse(j) : j) as T;
}

/** Voice for each part one after the other from `at`, with captions. Returns where each part starts. */
async function narrate(parts: string[], at = 0) {
  const out: { start: number; end: number; clipId: string }[] = [];
  let t = at;
  for (const text of parts) {
    if (!text.trim()) continue;
    const v = await generateVoice({ engine: 'edge', text, at: t, captions: true });
    out.push({ start: t, end: t + v.duration, clipId: v.clipId });
    t += v.duration + 0.25;
  }
  return out;
}

/** Stock shots (B-roll folder + Pexels when there is a key) over the narration, on a "Stock" track. */
async function fillStock(parts: { start: number; end: number; clipId: string }[], skip: { start: number; end: number }[] = []) {
  const p = S().project;
  let placed = 0;
  for (const part of parts) {
    const c = p.tracks.flatMap((t) => t.clips).find((x) => x.id === part.clipId);
    const m = c && p.media.find((x) => x.id === c.mediaId);
    if (!c || !m) continue;
    const words = await ensureTranscript(m);
    const plan = await window.ec.planBroll(words, c.in, c.out).catch(() => []);
    const ok = plan.filter((b) => !skip.some((s) => c.start + b.at < s.end && c.start + b.at + b.len > s.start));
    if (!ok.length) continue;
    const imp = await importPaths(ok.map((b) => b.path));
    let trackId = S().project.tracks.find((t) => t.kind === 'video' && t.name === 'Stock')?.id;
    if (!trackId) trackId = S().addTrack('video', 'Stock');
    for (const b of ok) {
      const mm = imp.media.find((x) => x.path === b.path) ?? S().project.media.find((x) => x.path === b.path);
      if (!mm) continue;
      S().addClip(mm.id, { trackId, start: c.start + b.at - c.in, in: 0, out: Math.min(b.len, mm.duration || b.len) });
      placed++;
    }
  }
  if (!placed) {
    const st = await window.ec.brollStatus();
    throw new Error(st.pexels ? 'Não encontrei planos de stock para este texto' : 'Sem planos de stock: põe vídeos na pasta de B-roll ou uma chave Pexels (Definições)');
  }
  return { placed };
}

async function music(mood: string) {
  const t = await window.ec.pickMusic(mood, R()?.id);
  if (!t) throw new Error('Não encontrei música (a biblioteca está vazia?)');
  const id = await addMusicFile(t.path, 0, undefined, 0.15);
  const total = projectDuration(S().project);
  const c = S().project.tracks.flatMap((x) => x.clips).find((x) => x.id === id);
  if (c && c.out - c.in > total) S().updateClip(id, { out: c.in + total });
  return { track: t.title, mood };
}

async function exportStage() {
  const file = await exportVideo({ ask: false, quality: 'alta' });
  if (!file) throw new Error('Exportação cancelada');
  return { file };
}

async function review(file: string, sheet?: number) {
  const p = S().project;
  const caps = textClips(p).filter((c) => !c.graphic).length;
  const speech = p.tracks.some((t) => t.clips.some((c) => p.media.find((m) => m.id === c.mediaId)?.hasAudio));
  return window.ec.qcReview(file, { expectedDuration: projectDuration(p), captions: caps, speech, ...(sheet ? { sheet } : {}) });
}

/** Looks at the edit without exporting it: a small draft in the app's data folder, measured, with a contact sheet. */
export async function reviewDraft(opts: { frames?: number; gpu?: boolean } = {}) {
  const file = await exportVideo({ ask: false, quality: 'leve', draft: true, gpu: opts.gpu });
  if (!file) throw new Error('Rascunho cancelado');
  return review(file, Math.max(4, Math.min(48, Math.round(opts.frames ?? 24))));
}

const pctOf = (v: string) => {
  const m = /^(\d{1,3}(?:[.,]\d+)?)\s*%$/.exec(v.trim());
  return m ? Math.min(100, Number(m[1]!.replace(',', '.'))) : null;
};

// ------------------------------------------------------------------ stages
type Out = { result: unknown; data?: Record<string, unknown> };
type Stage = (run: PipelineRun) => Promise<Out>;
const inp = (run: PipelineRun, k: string) => run.input[k] as string | undefined;

const STAGES: Record<string, Stage> = {
  // Own footage --------------------------------------------------------------
  'talking-head:fonte': async (run) => {
    let clip = speechVideo();
    const mediaId = inp(run, 'mediaId');
    if (mediaId && !S().project.tracks.some((t) => t.clips.some((c) => c.mediaId === mediaId))) {
      S().addClip(mediaId, { start: 0 });
      clip = speechVideo();
    }
    if (!clip) throw new Error('Põe o teu vídeo a falar na timeline (ou escolhe-o no painel)');
    const m = S().project.media.find((x) => x.id === clip.mediaId)!;
    const words = await ensureTranscript(m);
    return { result: { video: m.name, words: words.length }, data: { clipId: clip.id } };
  },
  'talking-head:pausas': async () => {
    const c = speechVideo();
    if (!c) throw new Error('O vídeo saiu da timeline');
    return { result: await cutSilences(c.id) };
  },
  'talking-head:erros': async () => {
    const list = await findSpeechMistakes();
    return { result: { candidates: list.length, cut: list.filter((m) => m.recommend === 'cut').length }, data: { mistakes: list } };
  },
  'talking-head:legendas': async () => ({ result: await autoCaptions() }),
  'talking-head:polimento': async () => ({ result: await polishEdit({ punch: true, sfx: true, music: 'auto', progress: false }) }),

  'clip-factory:fonte': async (run) => {
    const m = S().project.media.find((x) => x.id === inp(run, 'mediaId')) ?? S().project.media.find((x) => x.id === speechVideo()?.mediaId);
    if (!m) throw new Error('Escolhe o vídeo longo no painel');
    const words = await ensureTranscript(m);
    return { result: { video: m.name, minutes: +(m.duration / 60).toFixed(1), words: words.length }, data: { mediaId: m.id } };
  },
  'clip-factory:momentos': async (run) => {
    const list = await findHotclips({ mediaId: run.data.mediaId as string, count: Number(run.input.count) || 5 });
    return { result: { found: list.length }, data: { hotclips: list } };
  },
  'clip-factory:shorts': async (run) => {
    const all = (run.data.hotclips as Hotclip[]) ?? [];
    const pick = (run.data.picked as number[] | undefined) ?? all.map((_, i) => i);
    const out = await makeShorts(pick.map((i) => all[i]).filter((h): h is Hotclip => Boolean(h)), { mediaId: run.data.mediaId as string, reframe: 'face' });
    return { result: { made: out?.length ?? 0, files: out } };
  },

  'dobragem:legendas': async (run) => {
    if (!textClips(S().project).some((c) => !c.graphic)) await autoCaptions();
    const lang = inp(run, 'language');
    if (lang) await translateCaptions(lang, { mode: 'replace' });
    return { result: { captions: textClips(S().project).filter((c) => !c.graphic).length, language: lang ?? 'original' } };
  },
  'dobragem:dobrar': async () => ({ result: await dubCaptions({ mode: 'replace' }) }),

  // From a brief ---------------------------------------------------------------
  'documentario:plano': async (run) => {
    const j = await aiJson<unknown>(PL.scriptPrompt(String(run.input.brief), { seconds: Number(run.input.seconds) || 60 }));
    const script = PL.cleanScript(j);
    if (!script.sections.length) throw new Error('A IA não devolveu um guião utilizável: tenta outra vez');
    return { result: script, data: { script } };
  },
  'documentario:voz': async (run) => {
    const sc = run.data.script as PL.ExplainerScript;
    const parts = await narrate(sc.sections.map((s) => s.narration));
    return { result: { parts: parts.length, seconds: +(parts.at(-1)?.end ?? 0).toFixed(1) }, data: { parts } };
  },
  'documentario:stock': async (run) => ({ result: await fillStock(run.data.parts as never) }),

  'explainer:guiao': async (run) => STAGES['documentario:plano']!(run),
  'explainer:voz': async (run) => STAGES['documentario:voz']!(run),
  'explainer:cartoes': async (run) => {
    const sc = run.data.script as PL.ExplainerScript;
    const parts = run.data.parts as { start: number; end: number }[];
    const used: { start: number; end: number }[] = [];
    for (const [i, s] of sc.sections.entries()) {
      const at = parts[i]?.start ?? 0;
      const words = s.title.split(/\s+/);
      const headline = words.length > 1 ? `${words.slice(0, -1).join(' ')} *${words.at(-1)}*` : `*${s.title}*`;
      const pct = s.stat ? pctOf(s.stat.value) : null;
      const r =
        s.stat && pct !== null
          ? await addHerkCard('kallaway.t1-stat-donut', { slots: { kicker: s.title.toUpperCase(), stat: s.stat.value, label: s.stat.label, source: '' }, knobs: { 'data-pct': pct } }, at)
          : await addHerkCard('kallaway.t1-section-divider', { slots: { kicker: `— ${i + 1} —`, headline } }, at);
      used.push({ start: at, end: at + (r.duration || 4) });
    }
    return { result: { cards: used.length }, data: { cardSpans: used } };
  },
  'explainer:stock': async (run) => {
    try {
      return { result: await fillStock(run.data.parts as never, run.data.cardSpans as never) };
    } catch (e) {
      return { result: { placed: 0, note: (e as Error).message } };
    }
  },

  'trailer-ia:plano': async (run) => {
    const plan = await window.ec.aiVideoPlan(String(run.input.brief), { ratio: inp(run, 'ratio') ?? '16:9', style: 'cinematográfico, trailer' });
    return { result: { title: plan.title, shots: plan.shots.length }, data: { plan } };
  },
  'trailer-ia:custo': async (run) => {
    const model = inp(run, 'model') ?? 'bytedance/seedance-1-lite';
    const st = await window.ec.aiVideoStatus();
    if (!st.replicate) throw new Error('Falta a chave da Replicate (Definições > Vídeo IA)');
    const check = await window.ec.aiVideoEstimate(run.data.plan as AiVideoPlan, model);
    return { result: check, data: { model } };
  },
  'trailer-ia:gerar': async (run) => {
    const r = await window.ec.aiVideoGenerate(run.data.plan as AiVideoPlan, { model: run.data.model as string, confirm: true });
    const ok = r.shots.filter((s) => s.path).length;
    if (!ok) throw new Error(r.shots.find((s) => s.error)?.error ?? 'Nenhum plano foi gerado');
    return { result: { made: ok, failed: r.shots.length - ok }, data: { generated: r } };
  },
  'trailer-ia:montar': async (run) => {
    const placed = await placeAiVideo(run.data.generated as AiVideoResult, { at: 0, voice: { engine: 'edge', text: '' }, captions: true });
    return { result: { shots: placed.length } };
  },
};
// Shared tail stages.
for (const p of ['talking-head', 'dobragem', 'documentario', 'trailer-ia', 'explainer']) {
  STAGES[`${p}:exportar`] = async () => {
    const r = await exportStage();
    return { result: r, data: { file: r.file } };
  };
  STAGES[`${p}:revisao`] = async (run) => ({ result: await review(run.data.file as string) });
}
for (const p of ['documentario', 'trailer-ia', 'explainer']) STAGES[`${p}:musica`] = async (run) => ({ result: await music(p === 'trailer-ia' ? 'forte' : (inp(run, 'mood') ?? 'calma')) });

/** What happens when the Gui approves a gate (with his choice). */
const ON_APPROVE: Record<string, (run: PipelineRun, choice: unknown) => Promise<unknown>> = {
  'talking-head:erros': async (run, choice) => {
    const list = (run.data.mistakes as Mistake[]) ?? [];
    const ids = Array.isArray(choice) ? (choice as string[]) : list.filter((m) => m.recommend === 'cut').map((m) => m.id);
    const cuts = list.filter((m) => ids.includes(m.id)).map((m) => m.cut);
    return cuts.length ? asOneStep(() => applySpeechCuts(cuts)) : { cuts: 0 };
  },
  'clip-factory:momentos': async (run, choice) => {
    const all = (run.data.hotclips as Hotclip[]) ?? [];
    const picked = Array.isArray(choice) ? (choice as number[]).filter((i) => all[i]) : all.map((_, i) => i);
    if (!picked.length) throw new Error('Escolhe pelo menos um momento');
    set({ ...R()!, data: { ...R()!.data, picked } });
    return { picked: picked.length };
  },
  'trailer-ia:plano': async (_run, choice) => {
    if (choice && typeof choice === 'object' && Array.isArray((choice as AiVideoPlan).shots)) set({ ...R()!, data: { ...R()!.data, plan: choice } });
    return null;
  },
};

// ------------------------------------------------------------------ run control
export function startPipeline(id: string, input: Record<string, unknown> = {}) {
  const p = PL.pipelineById(id);
  if (!p) throw new Error(`Pipeline desconhecida: ${id}`);
  if (p.needs === 'brief' && !String(input.brief ?? '').trim()) throw new Error('Escreve o tema / conceito do vídeo');
  if (usePipeline.getState().busy) throw new Error('Já há uma etapa a correr');
  set(PL.newRun(id, input));
  return advance();
}

/** Run stages until a gate waits, a stage fails or the run ends. */
export async function advance(): Promise<PipelineRun> {
  let run = R();
  if (!run) throw new Error('Não há nenhuma produção a correr');
  if (usePipeline.getState().busy) return run;
  usePipeline.setState({ busy: true });
  try {
    while (!PL.finished(run)) {
      const cur = PL.current(run)!;
      if (cur.status === 'waiting') break;
      const fn = STAGES[`${run.pipeline}:${cur.id}`];
      if (!fn) throw new Error(`Etapa sem motor: ${cur.id}`);
      run = PL.start(run);
      set(run);
      try {
        const out = await asOneStep(() => fn(run!));
        run = PL.complete(R() ?? run, out.result, out.data ?? {});
        set(run);
      } catch (e) {
        run = PL.fail(R() ?? run, e);
        set(run);
        S().setStatus(`Fazer vídeo: ${(e as Error).message}`);
        break;
      }
    }
    if (PL.finished(run)) S().setStatus('Produção acabada');
    return run;
  } finally {
    usePipeline.setState({ busy: false });
  }
}

export async function approveStage(choice: unknown = null) {
  const run = R();
  if (!run) throw new Error('Não há nenhuma produção a correr');
  const cur = PL.current(run);
  if (!cur || cur.status !== 'waiting') throw new Error('Não há nada à espera de aprovação');
  const hook = ON_APPROVE[`${run.pipeline}:${cur.id}`];
  let applied: unknown = null;
  if (hook) applied = await hook(run, choice);
  set(PL.approve(R()!, choice ?? applied));
  return advance();
}

export function sendBackStage(stageId: string, why = '') {
  const run = R();
  if (!run) throw new Error('Não há nenhuma produção a correr');
  set(PL.sendBack(run, stageId, why));
  return advance();
}

export function retryStage() {
  return advance();
}

export function cancelPipeline() {
  set(null);
}

export function pipelineStatus() {
  const run = R();
  if (!run) return { running: false };
  const def = PL.pipelineById(run.pipeline)!;
  const cur = PL.current(run);
  return {
    running: !PL.finished(run),
    busy: usePipeline.getState().busy,
    pipeline: def.label,
    stage: cur ? def.stages[run.stage]?.label : null,
    status: cur?.status ?? 'done',
    error: cur?.error,
    stages: run.stages.map((s, i) => ({ id: s.id, label: def.stages[i]!.label, gate: Boolean(def.stages[i]!.gate), status: s.status, result: s.result, error: s.error })),
    decisions: run.decisions,
  };
}

