// Viewer proxies (electron/proxy.cjs): which light copy plays in place of heavy footage. Kept out of
// the project file (a proxy is a cache of this PC). The export never uses them.
import { create } from 'zustand';
import { useEditor } from './store';
import type { ProxyState } from './types';

const KEY = 'cinemex.proxies.enabled';
const readEnabled = () => {
  try {
    return localStorage.getItem(KEY) !== '0';
  } catch {
    return true;
  }
};

interface ProxyStore {
  enabled: boolean;
  files: Record<string, ProxyState>;
  setEnabled(on: boolean): void;
  apply(p: ProxyState & { path: string }): void;
}

export const useProxies = create<ProxyStore>((set) => ({
  enabled: readEnabled(),
  files: {},
  setEnabled(on) {
    try {
      localStorage.setItem(KEY, on ? '1' : '0');
    } catch {
      /* not saved: fine */
    }
    set({ enabled: on });
    if (on) void autoProxies();
  },
  apply(p) {
    set((s) => ({ files: { ...s.files, [p.path]: { status: p.status, progress: p.progress, proxy: p.proxy, error: p.error ?? null } } }));
  },
}));

/** The proxy the viewer should play for this file, or null (original). */
export function proxyOf(path: string): string | null {
  const s = useProxies.getState();
  if (!s.enabled) return null;
  const f = s.files[path];
  return f?.status === 'ready' && f.proxy ? f.proxy : null;
}

const asked = new Set<string>();
/** Asks the main process for proxies of the project's heavy videos (it skips light ones and made ones). */
export async function autoProxies() {
  if (!useProxies.getState().enabled) return;
  const list = useEditor
    .getState()
    .project.media.filter((m) => m.kind === 'video' && !asked.has(m.path))
    .map(({ path, kind, width, height, duration }) => ({ path, kind, width, height, duration }));
  if (!list.length) return;
  for (const m of list) asked.add(m.path);
  const st = await window.ec.proxyAuto(list).catch(() => null);
  if (st) for (const [path, v] of Object.entries(st)) useProxies.getState().apply({ path, ...v });
}

let started = false;
/** Called once by the app: follows progress and new media. */
export function initProxies() {
  if (started || !window.ec?.proxyAuto) return;
  started = true;
  window.ec.onProxyProgress((p) => useProxies.getState().apply(p));
  void window.ec.proxyStatus().then((s) => {
    for (const [path, v] of Object.entries(s.files)) useProxies.getState().apply({ path, ...v });
  });
  let last = '';
  useEditor.subscribe((s) => {
    const sig = s.project.media.map((m) => m.path).join('|');
    if (sig === last) return;
    last = sig;
    void autoProxies();
  });
  void autoProxies();
}
