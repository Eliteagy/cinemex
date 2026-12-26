// G1's voice in Cinemex: hears "Cinemex, ativar G1" (when the user turned that on), takes the request,
// gives it to the conversation (chat.ts) and reads the answer aloud. Speech becomes text on this PC
// (electron/ear.cjs); the microphone is closed whenever G1 is neither waiting for the phrase nor listening.
import { create } from 'zustand';
import { isRecording } from './aiTools';
import { useChat } from './chat';
import { createCutter, isSleep, parseWake, spoken } from './lib/g1/ear.js';
import { CLICK_TOOLS } from './lib/g1/engines.js';
import { mediaUrl } from './lib/project';
import { handleMcp } from './mcpHandler';
import type { AgentId } from './lib/g1/team.js';
import { useEditor } from './store';
import { agentTool } from './team';

/** off: not talking. listening / hearing (turning speech into text) / thinking / speaking: the capsule is on screen. */
export type Phase = 'off' | 'listening' | 'hearing' | 'thinking' | 'speaking';

interface G1State {
  phase: Phase;
  /** Wait for "Cinemex, ativar G1" (microphone open). Off by default. */
  wake: boolean;
  /** Read the answers to spoken requests aloud. */
  aloud: boolean;
  /** Microphone open right now. */
  mic: boolean;
  /** What the capsule shows: the words heard, then the answer. */
  line: string;
  error: string | null;
  confirm: { label: string; answer(ok: boolean): void } | null;
  setWake(on: boolean): void;
  setAloud(on: boolean): void;
  /** Start listening now (microphone button), or stop everything. */
  listen(): void;
  sleep(): void;
}

const KEY = { wake: 'cinemex.g1.wake', aloud: 'cinemex.g1.aloud' };
const VOICE = 'pt-PT-DuarteNeural';
const FIRST_MS = 12_000; // silence before the request
const AGAIN_MS = 8_000; // silence after an answer

/** Sound level (0..1) for the sphere: the user's voice, or G1's. */
export const g1Level = { value: 0 };

let timer = 0;
let player: HTMLAudioElement | null = null;
let turn = 0; // grows with every stop, so late answers are ignored

export const useG1 = create<G1State>((set, get) => ({
  phase: 'off',
  wake: localStorage.getItem(KEY.wake) === '1',
  aloud: localStorage.getItem(KEY.aloud) !== '0',
  mic: false,
  line: '',
  error: null,
  confirm: null,
  setWake(on) {
    localStorage.setItem(KEY.wake, on ? '1' : '0');
    set({ wake: on, error: null });
    void mic();
  },
  setAloud(on) {
    localStorage.setItem(KEY.aloud, on ? '1' : '0');
    set({ aloud: on });
  },
  listen() {
    if (get().phase !== 'off') return get().sleep();
    listenFor(FIRST_MS);
  },
  sleep() {
    turn++;
    clearTimeout(timer);
    player?.pause();
    player = null;
    get().confirm?.answer(false);
    if (useChat.getState().runVoice) useChat.getState().cancel();
    set({ phase: 'off', line: '' });
    void mic();
  },
}));

function listenFor(ms: number, line = '') {
  if (useEditor.getState().playing) useEditor.getState().setPlaying(false); // the video would talk over the user
  cutter.drop();
  useG1.setState({ phase: 'listening', line, error: null });
  void mic();
  wait(ms);
}
function wait(ms: number) {
  clearTimeout(timer);
  timer = window.setTimeout(() => (cutter.talking ? wait(1500) : useG1.getState().phase === 'listening' && useG1.getState().sleep()), ms);
}

// ------------------------------------------------------------------ microphone
const cutter = createCutter();
let open: { stream: MediaStream; ctx: AudioContext; node: ScriptProcessorNode } | null = null;
let opening = false;
let busy = false;

/** Is the microphone wanted now? */
const wanted = () => useG1.getState().wake || useG1.getState().phase !== 'off';

async function mic() {
  if (opening) return;
  if (!wanted()) return close();
  if (open) return;
  opening = true;
  try {
    void window.ec.g1Ear(true);
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const ctx = new AudioContext({ sampleRate: 16000 });
    const node = ctx.createScriptProcessor(1024, 1, 1);
    node.onaudioprocess = (e) => hearFrame(e.inputBuffer.getChannelData(0));
    ctx.createMediaStreamSource(stream).connect(node);
    node.connect(ctx.destination); // silent: nothing is written to the output
    open = { stream, ctx, node };
    useG1.setState({ mic: true });
    stream.getAudioTracks()[0]?.addEventListener('ended', () => close());
  } catch (e) {
    const name = (e as Error).name;
    useG1.setState({ phase: 'off', wake: false, error: name === 'NotFoundError' ? 'Não encontrei nenhum microfone' : name === 'NotAllowedError' ? 'O Windows não deixou usar o microfone' : `Microfone: ${(e as Error).message}` });
    useEditor.getState().setStatus(useG1.getState().error!);
    void window.ec.g1Ear(false);
  } finally {
    opening = false;
  }
  if (!wanted()) close();
}
function close() {
  if (!open) return;
  open.node.onaudioprocess = null;
  open.stream.getTracks().forEach((t) => t.stop());
  void open.ctx.close();
  open = null;
  cutter.drop();
  g1Level.value = 0;
  useG1.setState({ mic: false });
  void window.ec.g1Ear(false);
}

function hearFrame(f: Float32Array) {
  const { phase } = useG1.getState();
  const waiting = phase === 'off';
  // Deaf while the video plays, while G1 works or speaks, and during other recordings.
  if ((!waiting && phase !== 'listening') || useEditor.getState().playing || isRecording() || (waiting && (busy || useChat.getState().running))) return cutter.drop();
  const { level, piece } = cutter.push(f, waiting ? { pause: 0.7, max: 9 } : { pause: 1.1, max: 30 });
  if (!waiting) g1Level.value = Math.min(1, level * 9);
  if (piece) void understand(piece, waiting);
}

async function understand(piece: Int16Array, waiting: boolean) {
  const t = turn;
  busy = true;
  if (!waiting) {
    clearTimeout(timer);
    useG1.setState({ phase: 'hearing' });
  }
  try {
    const r = await window.ec.g1Hear(new Uint8Array(piece.buffer), waiting ? 'wake' : 'command');
    if (t !== turn) return;
    if (waiting) {
      const w = parseWake(r.text);
      if (!w.wake || !r.sure || !useG1.getState().wake || useG1.getState().phase !== 'off') return;
      if (w.rest.split(/\s+/).filter(Boolean).length < 2) return listenFor(FIRST_MS);
      // Asked in the same breath: hear it again with the better model.
      useG1.setState({ phase: 'hearing', line: w.rest, error: null });
      const again = parseWake((await window.ec.g1Hear(new Uint8Array(piece.buffer), 'command')).text);
      if (t === turn) ask(again.rest || w.rest);
      return;
    }
    const said = parseWake(r.text).wake ? parseWake(r.text).rest : r.text.trim();
    if (isSleep(r.text)) return useG1.getState().sleep();
    if (!said || !r.sure) return listenFor(AGAIN_MS, said ? '' : 'Não percebi. Diz outra vez.');
    ask(said);
  } catch (e) {
    if (t !== turn) return;
    const error = (e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    useG1.getState().sleep();
    useG1.setState({ error });
    useEditor.getState().setStatus(`G1: ${error}`);
  } finally {
    busy = false;
  }
}

function ask(said: string) {
  if (useChat.getState().running) return listenFor(AGAIN_MS, 'Ainda estou a acabar o pedido anterior.');
  clearTimeout(timer);
  g1Level.value = 0;
  useG1.setState({ phase: 'thinking', line: said });
  void useChat.getState().send(said, { voice: true });
}

// ------------------------------------------------------------------ the answer, aloud
useChat.subscribe((s, before) => {
  if (s.running || !before.running || !before.runVoice || useG1.getState().phase !== 'thinking') return;
  const m = s.threads[s.runKey ?? '']?.at(-1);
  if (m?.code === 'cancelled') return useG1.getState().sleep();
  void answer(m?.error ? `Não consegui. ${m.error}` : m?.text || 'Feito.');
});

async function answer(text: string) {
  const t = turn;
  const say = spoken(text);
  useG1.setState({ line: say });
  if (useG1.getState().aloud) {
    try {
      const { file } = await window.ec.ttsSpeak({ engine: 'edge', voice: VOICE, text: say });
      if (t !== turn) return;
      await play(mediaUrl(file));
    } catch (e) {
      if (t === turn) useEditor.getState().setStatus(`G1 sem voz: ${(e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`);
    }
  }
  if (t === turn) listenFor(AGAIN_MS, say);
}

async function play(url: string) {
  const el = (player = new Audio());
  el.crossOrigin = 'anonymous';
  el.src = url;
  const ctx = new AudioContext();
  const meter = ctx.createAnalyser();
  meter.fftSize = 512;
  ctx.createMediaElementSource(el).connect(meter).connect(ctx.destination);
  const buf = new Float32Array(meter.fftSize);
  const beat = window.setInterval(() => {
    meter.getFloatTimeDomainData(buf);
    g1Level.value = Math.min(1, Math.sqrt(buf.reduce((a, x) => a + x * x, 0) / buf.length) * 5);
  }, 33);
  try {
    useG1.setState({ phase: 'speaking' });
    await new Promise<void>((ok, no) => {
      el.onended = el.onpause = () => ok();
      el.onerror = () => no(new Error('não consegui tocar a resposta'));
      el.play().catch(no);
    });
  } finally {
    clearInterval(beat);
    g1Level.value = 0;
    if (player === el) player = null;
    void ctx.close();
  }
}

// ------------------------------------------------------------------ tools that need a click
/** Tool calls from the AIs. During a spoken request, the ones that write files, cost money or lose work wait for a click. */
export async function runTool(name: string, args: Record<string, unknown>, agent?: string) {
  if (agent) return agentTool(agent as AgentId, name, args);
  const label = Object.hasOwn(CLICK_TOOLS, name) ? CLICK_TOOLS[name] : null;
  if (label && useChat.getState().runVoice) {
    const ok = await new Promise<boolean>((resolve) => {
      const end = (v: boolean) => {
        clearTimeout(limit);
        useG1.setState({ confirm: null });
        resolve(v);
      };
      const limit = window.setTimeout(() => end(false), 60_000);
      useG1.getState().confirm?.answer(false);
      useG1.setState({ confirm: { label, answer: end } });
    });
    if (!ok) throw new Error('O Gui não confirmou esta ação no ecrã. Não tentes outra vez.');
  }
  return handleMcp(name, args);
}

/** Called once when the app starts. */
export function initG1() {
  void useChat.getState().checkStatus();
  if (useG1.getState().wake) void mic();
}
