import { useEffect } from 'react';
import { TopBar } from './components/TopBar';
import { useEditor } from './store';
import { importPaths } from './actions';
import { useState } from 'react';
import type { DoneExport } from './components/Deliver';
import { DeliverContext, Dock, resetDock } from './components/Dock';
import { G1Capsule } from './components/G1';
import { TeamCursors } from './components/TeamCursors';
import { G1Panel } from './components/G1Panel';
import { LigacaoPanel } from './components/Ligacao';
import { initCollab } from './collab';
import { initProxies } from './proxies';
import { useChat } from './chat';
import { initG1, runTool } from './g1';
import { handleKey, useKeys } from './keys';
import { Shortcuts } from './components/Shortcuts';
import { SettingsButton } from './components/Settings';
import { SoundFull } from './components/SoundFull';
import { CaptionsPage, ColorPage, DeliverPage, EditPage, FusionPage, MediaPage } from './components/Pages';
import { CutFull } from './components/CutPage';
import { MotionPage } from './components/MotionPage';
import { LibraryPage } from './components/LibraryPage';
import { OpenMontagePage } from './components/OpenMontagePage';
import { initOpenMontage } from './openmontageActions';

const PAGES = [
  { id: 'media', label: 'Média', icon: 'import' },
  { id: 'cut', label: 'Cut', icon: 'blade' },
  { id: 'edit', label: 'Editar', icon: 'scissors' },
  { id: 'motion', label: 'Motion', icon: 'spark' },
  { id: 'fusion', label: 'Fusion', icon: 'nodes' },
  { id: 'color', label: 'Cor', icon: 'color' },
  { id: 'sound', label: 'Som', icon: 'sound' },
  { id: 'captions', label: 'Legendas', icon: 'captions' },
  { id: 'deliver', label: 'Entregar', icon: 'export' },
  { id: 'library', label: 'Biblioteca', icon: 'play' },
  { id: 'openmontage', label: 'OpenMontage', icon: 'spark' },
] as const;

export function App() {
  const page = useEditor((s) => s.page);
  const [done, setDone] = useState<DoneExport[]>([]);
  // Bumped by "Repor painéis": the dock of this page is mounted again with its default arrangement.
  const [dockRev, setDockRev] = useState(0);
  const [mcp, setMcp] = useState('');
  useEffect(() => {
    void window.ec.mcpInfo().then((i) => setMcp(i.url));
  }, []);
  useEffect(() => window.ec.onMcpCall(runTool), []);
  useEffect(() => initG1(), []);
  useEffect(() => initCollab(), []);
  useEffect(() => initProxies(), []);
  useEffect(() => initOpenMontage(), []);
  // Cost control keeps spending per project (electron/costs.cjs).
  const projectName = useEditor((st) => st.project.name);
  useEffect(() => void window.ec.costsSetProject(projectName || ''), [projectName]);
  useEffect(() => void useEditor.getState().loadUserStyles(), []);
  useEffect(() => window.ec.onClaudeEvent((ev) => useChat.getState().onEvent(ev)), []);
  // Ctrl+K opens/closes the G1 conversation, also while typing in it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        e.stopPropagation();
        useChat.getState().toggle();
      }
    };
    addEventListener('keydown', onKey, true);
    return () => removeEventListener('keydown', onKey, true);
  }, []);

  // Keyboard shortcuts (not while typing in a field). What each key does: src/keys.ts, changed in "Atalhos".
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select')) return;
      if (handleKey(e)) e.preventDefault();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  // Drop files from Explorer anywhere on the window.
  useEffect(() => {
    const over = (e: DragEvent) => e.dataTransfer?.types.includes('Files') && e.preventDefault();
    const drop = (e: DragEvent) => {
      const files = [...(e.dataTransfer?.files ?? [])];
      if (!files.length) return;
      e.preventDefault();
      // Electron gives the real path of dropped files through webUtils (preload).
      const paths = files.map((f) => window.ec.pathForFile(f)).filter((p): p is string => Boolean(p));
      if (paths.length) void importPaths(paths);
    };
    addEventListener('dragover', over);
    addEventListener('drop', drop);
    return () => {
      removeEventListener('dragover', over);
      removeEventListener('drop', drop);
    };
  }, []);

  return (
    <div className={`app docked page-${page}`}>
      <TopBar />
      <DeliverContext.Provider value={{ done, add: (d) => setDone((x) => [d, ...x]) }}>
        {page === 'sound' ? (
          <SoundFull />
        ) : page === 'cut' ? (
          <CutFull />
        ) : page === 'media' ? (
          <MediaPage />
        ) : page === 'edit' ? (
          <EditPage />
        ) : page === 'motion' ? (
          <MotionPage />
        ) : page === 'fusion' ? (
          <FusionPage />
        ) : page === 'color' ? (
          <ColorPage />
        ) : page === 'captions' ? (
          <CaptionsPage />
        ) : page === 'deliver' ? (
          <DeliverPage />
        ) : page === 'library' ? (
          <LibraryPage />
        ) : page === 'openmontage' ? (
          <OpenMontagePage />
        ) : (
          <Dock key={`${page}:${dockRev}`} page={page} />
        )}
      </DeliverContext.Provider>
      <G1Panel />
      <G1Capsule />
      <TeamCursors />
      <LigacaoPanel />
      <Shortcuts />
      <nav className="pagebar" aria-label="Páginas">
        <div className="pages">
        {PAGES.map((p, i) => (
          <span key={p.id} className="pg">
            {i > 0 && <i className="pg-sep" aria-hidden="true">|</i>}
            <button className={page === p.id ? 'on' : ''} aria-pressed={page === p.id} onClick={() => useEditor.getState().setPage(p.id)} title={p.label}>
              <span>{p.label}</span>
            </button>
          </span>
        ))}
        </div>
        <SettingsButton />
        <button
          className="pill dock-reset"
          title="Põe os painéis desta página como vieram (tamanhos e posições)"
          onClick={() => {
            resetDock(page);
            setDockRev((r) => r + 1);
          }}
        >
          Repor painéis
        </button>
        <button className="pill dock-reset keys-open" title="Ver e mudar o que cada tecla faz" onClick={() => useKeys.getState().setOpen(true)}>
          Atalhos
        </button>
        <span className={`pill mcp${mcp ? ' on' : ''}`} title={mcp ? `Servidor MCP: ${mcp}` : 'Servidor MCP desligado'}>
          <span className="dot" />
          {mcp ? 'G1 pode editar' : 'MCP desligado'}
        </span>
      </nav>
    </div>
  );
}
