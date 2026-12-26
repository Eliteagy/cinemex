// G1's editing team: "edita a página 1" becomes a plan the user approves, then mice that edit the open
// project: the cutter first, captions and sound at the same time, the reviewer last (up to two rounds of
// corrections). The plan is one question to Claude; the cuts are made here, exact, from the sound; the other
// agents are headless Claude Code runs with their own tools (electron/team.cjs).
import { create } from 'zustand';
import { ensureTranscript } from './actions';
import { timelineWords } from './lib/autoedit.js';
import { SAY, TEAM, isNo, isYes, lostWords, parsePlan, parseReview, parseTeamOrder, planPrompt, removals, snapParts, type AgentId, type Fix, type Plan } from './lib/g1/team.js';
import { decodePeaks, dur, end, findClip, projectDuration } from './lib/project';
import { handleMcp } from './mcpHandler';
import { useEditor } from './store';
import { go, hide, place, rest, spawn, sweep } from './teamCursors';
import type { Clip, Project, Track } from './types';

export type AgentState = 'wait' | 'run' | 'done' | 'fail';
export interface Note {
  id: number;
  t: number;
  clip: string | null;
  text: string;
  ok: boolean;
}
type Stage = 'off' | 'plan' | 'ask' | 'work' | 'stopping' | 'end';

interface TeamState {
  stage: Stage;
  /** Chat messages that show the plan buttons and the team list. */
  askMsg: string | null;
  workMsg: string | null;
  /** "Mudar" was pressed: the next message says what to change. */
  changing: boolean;
  plan: Plan | null;
  agents: Record<AgentId, { state: AgentState; say: string }>;
  notes: Note[];
  /** Stretch of the timeline about to be removed. */
  flash: { from: number; to: number } | null;
}

const IDLE: TeamState['agents'] = {
  corte: { state: 'wait', say: '' },
  legendas: { state: 'wait', say: 'à espera dos cortes' },
  som: { state: 'wait', say: 'à espera dos cortes' },
  revisor: { state: 'wait', say: 'entra no fim' },
};

export const useTeam = create<TeamState>(() => ({ stage: 'off', askMsg: null, workMsg: null, changing: false, plan: null, agents: IDLE, notes: [], flash: null }));
const T = () => useTeam.getState();
const set = useTeam.setState;
const S = () => useEditor.getState();

export const teamBusy = () => ['plan', 'work', 'stopping'].includes(T().stage);

let tab = ''; // timeline of this job
let order = ''; // what the user asked besides "edita"
let planned: Project | null = null; // project the plan was made for
let parts: { in: number; out: number }[] = [];
let stopped = false;
let running = 0; // tool calls still working in the editor

const say = (id: AgentId, text: string, state?: AgentState) => set((s) => ({ agents: { ...s.agents, [id]: { state: state ?? s.agents[id].state, say: text } } }));
const check = () => {
  if (stopped) throw new Error('Parado.');
};
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const clean = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
const clock = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;

// ------------------------------------------------------------------ the video
const isSpeech = (p: Project, c: Clip) => {
  const m = p.media.find((x) => x.id === c.mediaId);
  return m?.kind === 'video' && m.hasAudio;
};
/** Track with the person speaking: the one with most seconds of video with sound. */
function mainTrack(p: Project): Track | null {
  const len = (t: Track) => t.clips.filter((c) => isSpeech(p, c)).reduce((a, c) => a + dur(c), 0);
  return p.tracks.filter((t) => t.kind === 'video' && !t.hidden && !t.locked).sort((a, b) => len(b) - len(a)).find((t) => len(t) > 0) ?? null;
}
/** Tracks the cut goes through on screen: the picture and its sound. */
export const cutTracks = (p: Project) => {
  const main = mainTrack(p);
  return main ? [main.id, ...p.tracks.filter((t) => t.of === main.id).map((t) => t.id)] : [];
};

/** Sound level of the timeline, 100 values per second. */
async function levels(p: Project, clips: Clip[]) {
  const out = new Uint8Array(Math.ceil(projectDuration(p) * 100) + 1);
  for (const c of clips) {
    const m = p.media.find((x) => x.id === c.mediaId)!;
    const raw = m.peaks ?? (await window.ec.peaks(m.path));
    if (!raw) continue;
    const peaks = decodePeaks(raw);
    const speed = c.speed ?? 1;
    for (let i = Math.max(0, Math.round(c.start * 100)); i < Math.min(out.length, Math.round(end(c) * 100)); i++) out[i] = Math.max(out[i]!, peaks[Math.round((c.in + (i / 100 - c.start) * speed) * 100)] ?? 0);
  }
  return out;
}

// ------------------------------------------------------------------ plan
async function makePlan(note: string): Promise<string> {
  stopped = false;
  set({ stage: 'plan', plan: null, changing: false, notes: [], flash: null, agents: IDLE, askMsg: null });
  try {
    if (!mainTrack(S().project)) {
      const m = S().project.media.filter((x) => x.kind === 'video' && x.hasAudio).sort((a, b) => b.duration - a.duration)[0];
      if (!m) throw new Error('Esta página não tem nenhum vídeo com fala. Importa o vídeo e pede outra vez.');
      S().addClip(m.id, { start: 0 });
    }
    const clips = () => mainTrack(S().project)!.clips.filter((c) => isSpeech(S().project, c));
    for (const id of new Set(clips().map((c) => c.mediaId!))) {
      await ensureTranscript(S().project.media.find((m) => m.id === id)!);
      check();
    }
    const p = S().project;
    const ids = new Set(clips().map((c) => c.id));
    const words = timelineWords(p).filter((w) => ids.has(w.clip));
    if (words.length < 3) throw new Error('Não ouvi fala neste vídeo. A equipa só edita vídeos com alguém a falar.');
    const total = projectDuration(p);
    const raw = await window.ec.aiAsk(planPrompt({ words, duration: total, note }), { model: 'opus' });
    check();
    const plan = parsePlan(raw, total);
    parts = snapParts(plan.parts, await levels(p, clips()), words);
    check();
    if (!parts.length) throw new Error('Não encontrei frases completas para montar este vídeo');
    planned = S().project;
    order = note;
    set({ stage: 'ask', plan });
    const left = parts.reduce((a, x) => a + x.out - x.in, 0);
    return `${plan.summary}\n\nO vídeo passa de ${clock(total)} para cerca de ${clock(left)}.${plan.warnings.length ? `\n\n${plan.warnings.map((w) => `- ${w}`).join('\n')}` : ''}\n\nAvanço?`;
  } catch (e) {
    set({ stage: 'off' });
    throw stopped ? new Error('Parado.') : new Error(clean(e));
  }
}

// ------------------------------------------------------------------ cuts
async function cut() {
  const main = mainTrack(S().project)!.id;
  const total = projectDuration(S().project);
  const sorted = [...parts].sort((a, b) => a.in - b.in).reduce<typeof parts>((list, x) => {
    const last = list.at(-1);
    if (last && x.in < last.out + 0.02) last.out = Math.max(last.out, x.out);
    else list.push({ ...x });
    return list;
  }, []);
  const gone = removals({ start: 0, in: 0, out: total }, sorted) ?? [];
  say('corte', gone.length ? 'a tirar os enganos' : 'a conferir', 'run');
  // Many cuts go faster: the whole pass takes about 15 s.
  const beat = Math.max(150, Math.min(520, 12_000 / Math.max(1, gone.length)));
  let shift = 0;
  for (const g of gone) {
    check();
    const from = g.from - shift;
    const to = g.to - shift;
    await go('corte', place.time(main, from), { ms: beat });
    check();
    S().splitAt(from);
    set({ flash: { from, to } });
    await go('corte', place.time(main, to), { ms: beat * 0.7 });
    check();
    await handleMcp('ripple_delete_range', { from, to });
    set({ flash: null });
    shift += to - from;
  }
  // Another order than the recording: every part moves to its place (they do not touch each other).
  const wanted = parts.map((x) => sorted.findIndex((s) => x.in >= s.in - 0.03 && x.out <= s.out + 0.03));
  if (wanted.some((w, i) => i > 0 && w < wanted[i - 1]!)) {
    const len = sorted.map((s) => s.out - s.in);
    const starts = len.map((_, i) => len.slice(0, i).reduce((a, b) => a + b, 0));
    starts.slice(1).forEach((t) => S().splitAt(t));
    const to = new Map<number, number>();
    let at = 0;
    for (const w of new Set(wanted)) {
      to.set(w, at);
      at += len[w]!;
    }
    const first = [...to.keys()][0]!;
    say('corte', 'a pôr pela ordem certa');
    await go('corte', place.time(main, starts[first]! + 0.2));
    check();
    S().commit((p) => {
      for (const t of p.tracks) {
        if (t.locked) continue;
        for (const c of t.clips) {
          const mid = c.start + dur(c) / 2;
          const k = starts.findIndex((s, i) => mid >= s && mid < s + len[i]!);
          if (k >= 0) c.start = Math.max(0, Math.round((c.start - starts[k]! + to.get(k)!) * 1000) / 1000);
        }
        t.clips.sort((a, b) => a.start - b.start);
      }
    });
    await go('corte', place.time(main, 0.2));
  }
  useEditor.setState({ markIn: null, markOut: null });
  S().seek(0);
  dispatchEvent(new Event('cinemex:zoomfit'));
  say('corte', gone.length ? 'cortes feitos' : 'não havia nada a cortar', 'done');
  await wait(900);
  hide('corte');
}

// ------------------------------------------------------------------ agents
/** Clips added since `before` (to show what a tool made). */
const added = (before: Project, kind: (c: Clip, t: Track) => boolean) => {
  const old = new Set(before.tracks.flatMap((t) => t.clips.map((c) => c.id)));
  return S().project.tracks.flatMap((t) => t.clips.filter((c) => !old.has(c.id) && kind(c, t))).sort((a, b) => a.start - b.start);
};
let drafts: Promise<unknown> = Promise.resolve(); // one draft render at a time

/** A tool call of an agent: its mouse goes there, clicks, and then the edit happens. */
export async function agentTool(id: AgentId, name: string, a: Record<string, unknown>): Promise<unknown> {
  if (T().stage !== 'work' || stopped) throw new Error('A edição foi parada. Não faças mais nada.');
  const p = S().project;
  const main = mainTrack(p)?.id ?? '';
  const total = projectDuration(p);
  const clip = typeof a.clip_id === 'string' ? findClip(p, a.clip_id)?.clip : undefined;
  running++;
  try {
    if (SAY[name]) say(id, id === 'revisor' && name === 'review_draft' ? 'a ver o vídeo' : SAY[name]!);
    const music = p.tracks.find((t) => t.kind === 'audio' && /^m[úu]sica/i.test(t.name))?.clips[0];
    if (clip) {
      // The picture shows the caption being changed.
      if (clip.text !== undefined) S().seek(clip.start + dur(clip) * 0.6);
      await go(id, place.clip(clip.id), { ms: 420 });
    }
    else if (name === 'ripple_delete_range') await go(id, place.time(main, Number(a.from) || 0));
    else if (name === 'list_music' || name === 'list_sfx' || name === 'add_music') await go(id, place.el('.bin-bar', 0.4, 0.6), { click: name !== 'add_music' || !music });
    else if (name === 'set_audio' && music) await go(id, place.clip(music.id, 0.3));
    else if (name === 'review_draft') await go(id, place.el('.stage', id === 'som' ? 0.3 : 0.6, 0.6));
    else if (name === 'apply_caption_model' || name === 'auto_captions' || name === 'check_captions' || name === 'get_transcript' || name === 'review_cuts' || name === 'get_project') await go(id, place.time(main, total * 0.08, 0.3), { click: name !== 'get_project' });
    if (stopped) throw new Error('A edição foi parada. Não faças mais nada.');
    // Long work: the mouse goes along what is being read.
    if (main && ['apply_caption_model', 'auto_captions', 'review_draft', 'check_captions'].includes(name)) sweep(id, place.lane(name === 'review_draft' && id === 'som' && music ? (findClip(p, music.id)?.track.id ?? main) : main, total));
    let work: Promise<unknown>;
    if (name === 'review_draft') work = drafts = drafts.catch(() => {}).then(() => handleMcp(name, a));
    else work = handleMcp(name, a);
    const out = await work.finally(() => rest(id));
    if (name === 'apply_caption_model' || name === 'auto_captions') {
      const made = added(p, (c) => c.text !== undefined);
      const few = made.filter((_, i) => i % Math.ceil(made.length / 8) === 0);
      for (const c of few) {
        S().seek(c.start + dur(c) * 0.6);
        await go(id, place.clip(c.id), { ms: 230 });
      }
    } else if (name === 'add_music' || name === 'add_sfx') {
      const c = added(p, (_, t) => t.kind === 'audio')[0];
      if (c) await go(id, place.clip(c.id, 0.08));
    }
    return out;
  } finally {
    running--;
  }
}

async function job(id: AgentId, task: string, done: string) {
  check();
  if (!T().agents[id].say || T().agents[id].state !== 'run') say(id, 'a começar', 'run');
  spawn(id);
  void go(id, place.time(mainTrack(S().project)?.id ?? '', projectDuration(S().project) * (id === 'som' ? 0.5 : 0.25), id === 'som' ? 1.2 : 0.2), { click: false });
  const { text } = await window.ec.teamRun(id, task);
  check();
  say(id, done, 'done');
  return text;
}

const ONE: Record<Fix['who'], [string, string]> = { legendas: ['a corrigir', 'legendas feitas'], som: ['a corrigir', 'som feito'], corte: ['a corrigir', 'cortes feitos'] };

async function work(): Promise<string> {
  const plan = T().plan!;
  const start = projectDuration(S().project);
  const failed: string[] = [];
  const credit: string[] = [];
  spawn('corte');
  say('corte', 'a ouvir a fala', 'run');
  dispatchEvent(new Event('cinemex:zoomfit'));
  const main = mainTrack(S().project)!.id;
  await go('corte', place.time(main, 0.2), { click: false });
  await cut();
  const asked = order ? `\nPedido do Gui: ${order}` : '';
  const text = plan.parts.map((x) => x.text).join(' ');
  const lost = lostWords(plan.parts, timelineWords(S().project));

  const attempt = async (id: AgentId, task: string, done: string) => {
    try {
      return await job(id, task, done);
    } catch (e) {
      check();
      say(id, 'não conseguiu', 'fail');
      failed.push(`${TEAM.find((a) => a.id === id)!.name}: ${clean(e)}`);
      return '';
    }
  };
  const [, sound] = await Promise.all([
    attempt('legendas', `Legenda este vídeo. Modelo: ${plan.model}.${asked}\n\nTexto que a pessoa diz:\n<fala>\n${text}\n</fala>`, 'legendas feitas'),
    attempt('som', `Trata do som deste vídeo. Ambiente da música: ${plan.mood}.${asked}`, 'som feito'),
  ]);
  credit.push(...sound.split('\n').filter((l) => /^\W*crédito:/i.test(l)).map((l) => l.replace(/^\W+/, '').trim()));

  let score: number | null = null;
  let open: Fix[] = [];
  let yours: string[] = [];
  for (let round = 0; round <= 2; round++) {
    say('revisor', 'a ver o vídeo', 'run');
    const before = open.length ? `\nNa volta anterior pediste isto; confirma se ficou:\n${open.map((f) => `- ${f.t.toFixed(1)} s: ${f.problem}`).join('\n')}` : '';
    const answer = await attempt('revisor', `Revê este vídeo.${asked}\n\nTexto que devia ficar:\n<fala>\n${text}\n</fala>${before}`, 'tudo certo');
    if (!answer) break;
    let r;
    try {
      r = parseReview(answer);
    } catch (e) {
      say('revisor', 'não conseguiu', 'fail');
      failed.push(`Revisor: ${clean(e)}`);
      break;
    }
    score = r.score;
    yours = r.yours;
    open = r.fixes;
    set({ notes: open.map((f, i) => ({ id: round * 10 + i, t: f.t, clip: f.clip, text: f.problem, ok: false })) });
    if (!open.length) break;
    say('revisor', open.length === 1 ? 'encontrei 1 erro' : `encontrei ${open.length} erros`, round < 2 ? 'run' : 'done');
    await go('revisor', place.time(mainTrack(S().project)?.id ?? '', open[0]!.t, 0.1));
    if (round === 2) break;
    const teams = (['corte', 'legendas', 'som'] as const).filter((w) => open.some((f) => f.who === w));
    const fix = async (w: Fix['who']) => {
      say(w, ONE[w][0], 'run');
      const mine = open.filter((f) => f.who === w);
      const ok = await attempt(w, `O revisor pediu estas correções. Faz só isto, com o mínimo de chamadas, e não recomeces do zero:\n${mine.map((f) => `- [${f.t.toFixed(2)} s]${f.clip ? ` clip ${f.clip}:` : ''} ${f.problem}. ${f.what}`).join('\n')}`, ONE[w][1]);
      if (w === 'corte') hide('corte');
      if (ok) set((s) => ({ notes: s.notes.map((n, i) => (open[i]?.who === w ? { ...n, ok: true } : n)) }));
    };
    // A cut moves everything after it: it goes first, alone.
    if (teams.includes('corte')) await fix('corte');
    await Promise.all(teams.filter((w) => w !== 'corte').map(fix));
    await wait(1200);
    set({ notes: [] });
  }
  await wait(1500);
  set({ notes: [] });
  S().seek(0);
  const now = projectDuration(S().project);
  const left = [...open.map((f) => `${clock(f.t)}: ${f.problem}`), ...yours, ...plan.warnings, ...(lost.length ? [`Confirma o corte: não encontrei "${lost.slice(0, 5).join(', ')}"`] : []), ...failed, ...credit];
  return `${failed.length ? 'Acabei, mas nem tudo correu bem' : 'Vídeo pronto'}: ${clock(start)} passaram a ${clock(now)}.${score === null ? '' : ` Nota do revisor: ${score}/10.`}${left.length ? `\n\nVê com os teus olhos:\n${left.map((l) => `- ${l}`).join('\n')}` : ''}`;
}

async function runTeam(): Promise<string> {
  const past = S().past;
  const before = S().project;
  stopped = false;
  set({ stage: 'work', agents: IDLE, notes: [], flash: null });
  S().setPlaying(false);
  S().setPage('edit');
  S().lockTab('A G1 está a editar esta página. Espera que acabe ou carrega em "Parar tudo".');
  try {
    await wait(350); // the page is drawn
    return await work();
  } catch (e) {
    throw stopped ? new Error('Parado. O que já estava feito ficou; "Desfazer tudo" volta ao início.') : new Error(clean(e));
  } finally {
    set({ stage: 'stopping', flash: null, notes: [] });
    void window.ec.teamStop();
    // A tool that was already working must finish before another tab can open.
    for (let i = 0; running > 0 && i < 1200; i++) await wait(250);
    TEAM.forEach((a) => hide(a.id));
    S().lockTab(null);
    if (stopped) {
      set((s) => ({ agents: Object.fromEntries(Object.entries(s.agents).map(([k, v]) => [k, v.state === 'done' || v.state === 'fail' ? v : { ...v, say: 'parado' }])) as TeamState['agents'] }));
      S().setStatus('G1 parada');
    }
    // The whole job is one step of Ctrl+Z.
    if (S().project !== before) useEditor.setState({ past: [...past, before], future: [] });
    set({ stage: 'end' });
  }
}

export function stopTeam() {
  if (!teamBusy() || stopped) return;
  stopped = true;
  const s = T().stage;
  if (s === 'plan') void window.ec.cancelAi();
  else {
    set({ stage: 'stopping' });
    void window.ec.teamStop();
    if (running) void window.ec.cancelExport();
  }
}

// ------------------------------------------------------------------ the conversation
export interface Turn {
  kind: 'plan' | 'work' | 'say';
  run(): Promise<string>;
}
/** What a message to G1 means for the team, or null when it is a normal request. May open the tab asked for. */
export function teamTurn(text: string): Turn | null {
  const o = parseTeamOrder(text);
  if (o) {
    const tabs = S().timelines;
    if (o.page !== null) {
      const t = tabs[o.page - 1];
      if (!t) return { kind: 'say', run: async () => (tabs.length === 1 ? 'Só tens uma página aberta.' : `Só tens ${tabs.length} páginas abertas.`) };
      S().switchTimeline(t.id);
    }
    tab = S().activeTimeline;
    return { kind: 'plan', run: () => makePlan(o.note) };
  }
  if (T().stage !== 'ask' || S().activeTimeline !== tab) return null;
  if (T().changing) return { kind: 'plan', run: () => makePlan([order, text].filter(Boolean).join('. ')) };
  if (isNo(text)) {
    return {
      kind: 'say',
      run: async () => {
        set({ stage: 'off', plan: null, askMsg: null });
        return 'Está bem, não mexi em nada.';
      },
    };
  }
  if (!isYes(text)) return null;
  // Edited after the plan: its times are no longer right.
  if (S().project !== planned) return { kind: 'plan', run: async () => `Mexeste no vídeo depois do plano, por isso fiz outro. ${await makePlan(order)}` };
  return { kind: 'work', run: runTeam };
}
