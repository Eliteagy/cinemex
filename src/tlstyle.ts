// Timeline style chosen on this computer (After Effects, DaVinci, Premiere, CapCut) and the view
// state each style needs. Nothing here goes into the project: the same .ecproj opens in any style.
import { create } from 'zustand';
import type { KeyProp } from './types';
import { hasGaps, isTlStyle, type TlStyle } from './lib/tlstyles.js';
import { useEditor } from './store';

export type TrimMode = 'auto' | 'ripple' | 'roll' | 'slip' | 'slide';
/** Premiere's extra pointer tools (the others are the store's select / trim / blade). */
export type ExtraTool = 'hand' | 'type' | null;
/** After Effects property rows: one property (P, S, R, T), only animated ones (U) or all. */
export type AeShow = 'all' | 'keyed' | 'position' | 'scale' | 'rotation' | 'opacity';
export interface KfRef {
  clipId: string;
  prop: KeyProp;
  /** Local time (seconds from the clip start), as stored in the keyframe. */
  t: number;
}

const STORE = 'cinemex.tlstyle.v1';
function load(): { style: TlStyle; magnetic: boolean } {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? '{}');
    return { style: isTlStyle(v?.style) ? v.style : 'davinci', magnetic: v?.magnetic !== false };
  } catch {
    return { style: 'davinci', magnetic: true };
  }
}
function save(v: { style: TlStyle; magnetic: boolean }) {
  try {
    localStorage.setItem(STORE, JSON.stringify(v));
  } catch {
    /* no storage: the choice lasts until the app closes */
  }
}

export interface TlState {
  style: TlStyle;
  setStyle(s: TlStyle): void;
  /** Trim tool flavour (Premiere's B ripple, N rolling, Y slip, U slide). 'auto' = Resolve's trim tool. */
  trimMode: TrimMode;
  setTrimMode(m: TrimMode): void;
  extraTool: ExtraTool;
  setExtraTool(t: ExtraTool): void;
  /** Premiere track targeting: track id -> off (targeted by default). */
  untargeted: Record<string, boolean>;
  toggleTarget(id: string): void;
  /** CapCut: the main track closes its gaps by itself. */
  magnetic: boolean;
  setMagnetic(v: boolean): void;
  /** After Effects: open layers (twirled down) and which property rows show. */
  aeOpen: Record<string, boolean>;
  toggleAeOpen(id: string, v?: boolean): void;
  aeShow: AeShow;
  setAeShow(s: AeShow): void;
  graph: boolean;
  setGraph(v: boolean): void;
  kfSel: KfRef[];
  setKfSel(k: KfRef[]): void;
}

const first = load();
export const useTl = create<TlState>((set, get) => ({
  style: first.style,
  setStyle(style) {
    // CapCut never closes gaps behind the Gui's back: with gaps on the main track the magnet waits for N.
    const magnetic = style === 'capcut' && get().style !== 'capcut' && hasGaps(useEditor.getState().project) ? false : get().magnetic;
    set({ style, magnetic, trimMode: 'auto', extraTool: null, kfSel: [] });
    save({ style, magnetic });
  },
  trimMode: 'auto',
  setTrimMode: (trimMode) => set({ trimMode, extraTool: null }),
  extraTool: null,
  setExtraTool: (extraTool) => set({ extraTool }),
  untargeted: {},
  toggleTarget: (id) => set((s) => ({ untargeted: { ...s.untargeted, [id]: !s.untargeted[id] } })),
  magnetic: first.magnetic,
  setMagnetic(magnetic) {
    set({ magnetic });
    save({ style: get().style, magnetic });
  },
  aeOpen: {},
  toggleAeOpen: (id, v) => set((s) => ({ aeOpen: { ...s.aeOpen, [id]: v ?? !s.aeOpen[id] } })),
  aeShow: 'all',
  setAeShow: (aeShow) => set({ aeShow }),
  graph: false,
  setGraph: (graph) => set({ graph }),
  kfSel: [],
  setKfSel: (kfSel) => set({ kfSel }),
}));

// A project opened in CapCut style with gaps on its main track: the magnet waits for N (nothing moves by itself).
useEditor.subscribe((s, prev) => {
  if (s.filePath !== prev.filePath && useTl.getState().style === 'capcut' && useTl.getState().magnetic && hasGaps(s.project)) useTl.setState({ magnetic: false });
});
