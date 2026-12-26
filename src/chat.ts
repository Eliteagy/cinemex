// G1's conversation: one message list per project. G1 is the only name the user sees; the work is done by
// Claude (Claude Code CLI), GPT (Codex CLI) or Gemini (OmniRoute) in the main process. In "auto" the
// next one takes over when one is missing or used up (src/lib/g1/engines.js).
import { create } from 'zustand';
import type { AiProvider, ClaudeEvent, Project } from './types';
import { ORDER, enginesFor, shouldMoveOn, withRecap, type EngineChoice } from './lib/g1/engines.js';
import { useEditor } from './store';
import { stopTeam, teamBusy, teamTurn, useTeam } from './team';

export interface ToolChip {
  id: string;
  tool: string;
  area: string;
  ok?: boolean;
}
export interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  tools: ToolChip[];
  error?: string;
  code?: string;
  pending?: boolean;
  /** "Claude sem resposta, passei ao ChatGPT" */
  note?: string;
  /** The project before and after this answer, for "Desfazer tudo". */
  before?: Project;
  after?: Project;
  /** Answer of the editing team (team.ts): its plan, or its work. */
  team?: 'plan' | 'work';
}

/** Display names of the engines. */
export const AI_NAMES: Record<AiProvider, string> = { claude: 'Claude', gemini: 'Gemini', gpt: 'ChatGPT' };

const ENGINE_KEY = 'cinemex.g1.engine';
const savedEngine = (): EngineChoice => {
  const v = localStorage.getItem(ENGINE_KEY) as AiProvider | null;
  return v && ORDER.includes(v) ? v : 'auto';
};

interface ChatState {
  open: boolean;
  engine: EngineChoice;
  setEngine(e: EngineChoice): void;
  threads: Record<string, ChatMsg[]>;
  running: boolean;
  runKey: string | null;
  startedAt: number;
  model: string;
  /** Which engines are on this PC (undefined = not checked yet). */
  installed: Partial<Record<AiProvider, boolean>>;
  /** When each engine last failed to answer. */
  down: Partial<Record<AiProvider, number>>;
  /** Engine of the running turn (its events belong to it). */
  runProvider: AiProvider;
  /** The running request was spoken: some tools then need a click (g1.ts). */
  runVoice: boolean;
  lastMessageId: string | null;
  toggle(force?: boolean): void;
  send(text: string, o?: { voice?: boolean }): Promise<void>;
  cancel(): void;
  reset(): void;
  undoAnswer(id: string): void;
  onEvent(ev: ClaudeEvent): void;
  checkStatus(): Promise<void>;
}

/** One conversation per project: its file, or its name while unsaved. */
export const projectKey = () => {
  const s = useEditor.getState();
  return s.filePath || `sem-ficheiro:${s.project.name}`;
};

let seq = 0;
const mid = () => `m${Date.now().toString(36)}${(seq++).toString(36)}`;

const VOICE_NOTE = '[Pedido falado: pode ter palavras mal ouvidas. "Aqui" é a agulha (playhead); "este clip" é o selecionado ou o que está na agulha. Responde numa só frase curta, para ser lida em voz alta.]\n';

export const useChat = create<ChatState>((set, get) => {
  let queue: AiProvider[] = []; // engines still to try in this turn
  let prompt = '';
  let project = '';
  const lastEngine: Record<string, AiProvider> = {}; // conversation -> engine of its last answer

  /** Update the assistant message of the running turn. */
  const patchRun = (fn: (m: ChatMsg) => ChatMsg) => {
    const key = get().runKey;
    if (!key) return;
    set((s) => {
      const list = s.threads[key] ?? [];
      const i = list.length - 1;
      if (i < 0 || list[i]!.role !== 'assistant') return s;
      const next = list.slice();
      next[i] = fn(list[i]!);
      return { threads: { ...s.threads, [key]: next } };
    });
  };
  const runMsg = () => get().threads[get().runKey ?? '']?.at(-1);
  const finish = () => {
    if (!get().running) return;
    patchRun((m) => ({ ...m, pending: false, after: useEditor.getState().project }));
    set({ running: false, runVoice: false });
  };

  const start = async (who: AiProvider) => {
    set({ runProvider: who, lastMessageId: null });
    const past = (get().threads[project] ?? []).slice(0, -2);
    const text = lastEngine[project] && lastEngine[project] !== who ? withRecap(prompt, past) : prompt;
    try {
      await window.ec.claudeSend(project, (get().runVoice ? VOICE_NOTE : '') + text, who);
    } catch (e) {
      const error = e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e);
      if (!moveOn(who, undefined, error)) {
        patchRun((m) => ({ ...m, error }));
        finish();
      }
    }
  };
  const moveOn = (who: AiProvider, code: string | undefined, error: string) => {
    const usedTools = Boolean(runMsg()?.tools.length);
    if (!shouldMoveOn({ code, error, usedTools })) return false;
    set((s) => ({ down: { ...s.down, [who]: Date.now() } }));
    const next = queue.shift();
    if (!next) return false;
    patchRun((m) => ({ ...m, text: '', note: `${AI_NAMES[who]} sem resposta, passei ao ${AI_NAMES[next]}` }));
    void start(next);
    return true;
  };

  return {
    open: false,
    engine: savedEngine(),
    setEngine(engine) {
      localStorage.setItem(ENGINE_KEY, engine);
      set({ engine, model: '' });
      void get().checkStatus();
    },
    runProvider: 'claude',
    runVoice: false,
    threads: {},
    running: false,
    runKey: null,
    startedAt: 0,
    model: '',
    installed: {},
    down: {},
    lastMessageId: null,
    toggle(force) {
      const open = force ?? !get().open;
      set({ open });
      if (open) void get().checkStatus();
    },
    async checkStatus() {
      const all = await Promise.all(ORDER.map(async (p) => [p, await window.ec.claudeStatus(p).then((s) => s.installed, () => false)] as const));
      set({ installed: Object.fromEntries(all) });
    },
    async send(raw, o = {}) {
      const text = raw.trim();
      if (!text || get().running) return;
      const s = get();
      const turn = teamTurn(text); // may open another tab
      project = projectKey();
      prompt = text;
      const user: ChatMsg = { id: mid(), role: 'user', text, tools: [] };
      const bot: ChatMsg = { id: mid(), role: 'assistant', text: '', tools: [], pending: true, before: useEditor.getState().project };
      const key = project;
      set((x) => ({ threads: { ...x.threads, [key]: [...(x.threads[key] ?? []), user, bot] }, running: true, runVoice: Boolean(o.voice), runKey: key, startedAt: Date.now() }));
      if (turn) {
        const team = turn.kind === 'say' ? undefined : turn.kind;
        patchRun((m) => ({ ...m, team, before: turn.kind === 'work' ? m.before : undefined }));
        if (turn.kind === 'plan') useTeam.setState({ workMsg: null });
        if (turn.kind === 'work') useTeam.setState({ workMsg: bot.id, askMsg: null });
        if (team) set({ open: true });
        try {
          const answer = await turn.run();
          patchRun((m) => ({ ...m, text: answer }));
          if (turn.kind === 'plan') useTeam.setState({ askMsg: bot.id });
        } catch (e) {
          const error = (e as Error).message;
          patchRun((m) => ({ ...m, error, ...(error.startsWith('Parado') ? { code: 'cancelled' } : {}) }));
        }
        return finish();
      }
      queue = enginesFor(s.engine, s.installed, s.down);
      await start(queue.shift()!);
    },
    cancel() {
      if (teamBusy()) return stopTeam();
      queue = [];
      void window.ec.claudeCancel(get().runProvider);
    },
    reset() {
      const key = projectKey();
      queue = [];
      if (teamBusy()) return stopTeam();
      if (useTeam.getState().stage !== 'off') useTeam.setState({ stage: 'off', plan: null, askMsg: null, workMsg: null });
      if (get().running) void window.ec.claudeCancel(get().runProvider);
      for (const p of ORDER) void window.ec.claudeReset(key, p);
      delete lastEngine[key];
      set((s) => ({ threads: { ...s.threads, [key]: [] }, running: false, runVoice: false }));
    },
    undoAnswer(id) {
      const m = (get().threads[projectKey()] ?? []).find((x) => x.id === id);
      const s = useEditor.getState();
      if (!m?.before || s.project !== m.after) return;
      // One step in the history, so Ctrl+Z brings the edits back.
      useEditor.setState({ project: m.before, past: [...s.past, s.project], future: [], dirty: true });
      s.setStatus('Desfiz o que a G1 fez (Ctrl+Z volta a pôr)');
    },
    onEvent(ev) {
      if (!get().running || (ev.who && ev.who !== get().runProvider)) return; // late events of another engine
      switch (ev.type) {
        case 'init':
          set({ model: ev.model });
          break;
        case 'text': {
          const sep = get().lastMessageId && ev.messageId && ev.messageId !== get().lastMessageId;
          set({ lastMessageId: ev.messageId });
          patchRun((m) => ({ ...m, text: m.text + (sep && m.text && !m.text.endsWith('\n') ? '\n\n' : '') + ev.delta }));
          break;
        }
        case 'tool':
          patchRun((m) => (m.tools.some((t) => t.id === ev.id) ? m : { ...m, tools: [...m.tools, { id: ev.id, tool: ev.tool, area: ev.area }] }));
          break;
        case 'tool_result':
          patchRun((m) => ({ ...m, tools: m.tools.map((t) => (t.id === ev.id ? { ...t, ok: ev.ok } : t)) }));
          break;
        case 'done': {
          const who = get().runProvider;
          if (ev.code === 'missing') set((s) => ({ installed: { ...s.installed, [who]: false } }));
          if (!ev.ok && moveOn(who, ev.code, ev.error || '')) break;
          if (ev.ok) {
            lastEngine[project] = who;
            set((s) => ({ down: { ...s.down, [who]: undefined } }));
          }
          patchRun((m) => ({
            ...m,
            pending: false,
            text: ev.ok && !m.text && ev.text ? ev.text : m.text,
            ...(ev.ok ? {} : { error: ev.error || 'Falhou', code: ev.code }),
          }));
          break;
        }
        case 'exit':
          finish();
          break;
      }
    },
  };
});
