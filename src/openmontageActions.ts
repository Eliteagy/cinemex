// OpenMontage page: state and actions. The engine is a separate program (electron/openmontage.cjs);
// here we only ask, show what it wrote, answer its approval points and bring the result to the timeline.
import { create } from 'zustand';
import { useEditor } from './store';
import { importPaths } from './actions';
import { asOneStep } from './aiTools';
import { projectDuration } from './lib/project';
import type { OmItem, OmRequest, OmState, OmStatus } from './types';

const S = () => useEditor.getState();

interface OmStore {
  status: OmStatus | null;
  list: OmItem[];
  /** Production on screen; null = "Que vídeo queres fazer?". */
  open: string | null;
  state: OmState | null;
  /** What the engine is doing now (last tool description). */
  activity: string;
  installing: boolean;
  installText: string;
  error: string;
  /** What the last "Pôr na timeline" could not bring. */
  warnings: string[];
}
export const useOm = create<OmStore>(() => ({ status: null, list: [], open: null, state: null, activity: '', installing: false, installText: '', error: '', warnings: [] }));
const set = useOm.setState;
const fail = (e: unknown) => set({ error: (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') });

export async function refreshOm() {
  try {
    const [status, list] = await Promise.all([window.ec.omStatus(), window.ec.omList()]);
    const open = useOm.getState().open;
    const state = open ? await window.ec.omState(open) : null;
    // The user may have opened another production while this was loading.
    set(useOm.getState().open === open ? { status, list, state, installing: status.busy?.kind === 'install' } : { status, list });
  } catch (e) {
    fail(e);
  }
}

export function openOm(id: string | null) {
  set({ open: id, state: null, error: '', warnings: [], activity: '' });
  void refreshOm();
}

export function initOpenMontage() {
  const off = window.ec.onOmEvent((ev) => {
    if (ev.type === 'install') set({ installing: true, installText: ev.text });
    else if (ev.type === 'installed') {
      set({ installing: false, installText: '', error: ev.ok ? '' : `A instalação falhou: ${ev.error ?? ''}` });
      void refreshOm();
    } else if (ev.type === 'tool') {
      // A sentence about the step, not a bare file name.
      if (ev.id === useOm.getState().open && ev.about.includes(' ')) set({ activity: ev.about });
    } else if (ev.type === 'done') {
      set({ activity: '' });
      void refreshOm();
      if (S().page !== 'openmontage') S().setStatus(ev.ok ? 'OpenMontage: já podes ver o próximo passo' : `OpenMontage parou: ${ev.error ?? ''}`);
    }
  });
  // The files change while the engine works: read them again every few seconds.
  const timer = setInterval(() => {
    if (useOm.getState().status?.busy && S().page === 'openmontage') void refreshOm();
  }, 4000);
  return () => {
    off();
    clearInterval(timer);
  };
}

export async function installOm() {
  set({ error: '', installing: true, installText: 'A preparar…' });
  try {
    await window.ec.omInstall();
  } catch (e) {
    set({ installing: false });
    fail(e);
  }
}

export async function startOm(a: OmRequest) {
  set({ error: '' });
  const { id } = await window.ec.omStart(a);
  openOm(id);
  return id;
}

export async function replyOm(id: string, a: { approve?: boolean; text?: string; spend?: boolean }) {
  set({ error: '' });
  await window.ec.omReply(id, a);
  await refreshOm();
}

/** Runs an action of the page and shows its error there. */
export async function tryOm(fn: () => Promise<unknown>) {
  try {
    await fn();
    return true;
  } catch (e) {
    fail(e);
    return false;
  }
}

/** Final video on one track, or the separate pieces on "OM ..." tracks, after what is already on the timeline. One undo step. */
export async function placeOm(id: string, mode: 'video' | 'assets' = 'video') {
  const r = await window.ec.omImport(id, mode);
  const imp = await importPaths([...new Set(r.pieces.map((p) => p.path))]);
  const warnings = [...r.warnings, ...imp.errors];
  const clips = await asOneStep(async () => {
    if (!S().project.tracks.some((t) => t.clips.length)) S().setCanvas(r.ratio);
    const at = projectDuration(S().project);
    const tracks = new Map<string, string>();
    let n = 0;
    for (const p of r.pieces) {
      const m = S().project.media.find((x) => x.path === p.path);
      if (!m) continue;
      const kind = m.kind === 'audio' ? 'audio' : 'video';
      const key = `${kind}:${p.track}`;
      if (!tracks.has(key)) tracks.set(key, S().addTrack(kind, p.track));
      const clip = S().addClip(m.id, { trackId: tracks.get(key), start: at + p.start, in: p.in, out: p.out ?? undefined });
      if ((p.speed && p.speed !== 1) || p.volume !== undefined) S().updateClip(clip, { ...(p.speed && p.speed !== 1 ? { speed: p.speed } : {}), ...(p.volume !== undefined ? { volume: p.volume } : {}) });
      n++;
    }
    S().seek(at);
    return n;
  });
  if (!clips) throw new Error(`Nada foi posto na timeline. ${warnings.join(' · ')}`);
  set({ warnings });
  S().setStatus(`OpenMontage: ${clips === 1 ? 'vídeo' : `${clips} peças`} na timeline${warnings.length ? ` (${warnings.length} avisos na página OpenMontage)` : ''}`);
  return { clips, warnings, credits: r.credits };
}
