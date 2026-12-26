// Page header, like the approved mock (docs/design/app-toda-mock.png): "Cinemex | <page>", a big
// timecode, the transport, master volume and meter on the left; the project actions on the right
// (name, format, open, CapCut, Ligação, Claude / Gemini / GPT, undo, Guardar, Exportar, shortcuts).
import { useEffect, useState } from 'react';
import { useEditor } from '../store';
import type { Page } from '../store';
import { PRESETS, fmtTime, projectDuration } from '../lib/project';
import type { CanvasPreset } from '../types';
import { exportVideo, importCapcut, openProject, saveProject } from '../actions';
import { cleanMaster } from '../lib/audiofx.js';
import { Icon } from './Icon';
import { AI_NAMES, useChat } from '../chat';
import { LigacaoButton } from './Ligacao';
import { Meter } from './SoundPage';
import { useKeys } from '../keys';

export const PAGE_TITLES: Record<Page, string> = { media: 'Média', cut: 'Cut', edit: 'Editar', motion: 'Motion', fusion: 'Fusion', color: 'Cor', sound: 'Som', captions: 'Legendas', deliver: 'Entregar', library: 'Biblioteca', openmontage: 'OpenMontage' };

const st = useEditor.getState;

export function TopBar() {
  const name = useEditor((s) => s.project.name);
  const page = useEditor((s) => s.page);
  const preset = useEditor((s) => s.project.canvas.preset);
  const fps = useEditor((s) => s.project.canvas.fps || 30);
  const playhead = useEditor((s) => s.playhead);
  const playing = useEditor((s) => s.playing);
  const total = useEditor((s) => projectDuration(s.project));
  const master = useEditor((s) => s.project.master);
  const dirty = useEditor((s) => s.dirty);
  const exporting = useEditor((s) => s.exportProgress !== null);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const chatOpen = useChat((s) => s.open);
  const chatRunning = useChat((s) => s.running);
  const provider = useChat((s) => s.provider);
  const runProvider = useChat((s) => s.runProvider);
  const [draft, setDraft] = useState(name);
  useEffect(() => setDraft(name), [name]);
  const ms = cleanMaster(master);
  const step = 1 / fps;

  return (
    <header className="topbar v3">
      <div className="brand">
        <img className="logo" src="logo.png" alt="" />
        <span>Cinemex</span>
        <i className="tb-bar" aria-hidden="true" />
        <span className="tb-page">{PAGE_TITLES[page]}</span>
      </div>
      <div className="tb-tc" aria-label="Posição">
        {fmtTime(playhead, fps)}
      </div>
      <div className="tb-transport" role="group" aria-label="Transporte">
        <button onClick={() => st().seek(0)} title="Início (Home)" aria-label="Início">
          <Icon name="start" />
        </button>
        <button onClick={() => st().seek(Math.max(0, st().playhead - step))} title="Frame anterior (←)" aria-label="Frame anterior">
          <Icon name="undo" />
        </button>
        <button onClick={() => (st().setPlaying(false), st().seek(0))} title="Parar" aria-label="Parar">
          <Icon name="stop" />
        </button>
        <button className="play" onClick={() => st().setPlaying(!playing)} title="Reproduzir / pausa (Espaço)" aria-label={playing ? 'Pausa' : 'Reproduzir'}>
          <Icon name={playing ? 'pause' : 'play'} />
        </button>
        <button onClick={() => st().seek(st().playhead + step)} title="Frame seguinte (→)" aria-label="Frame seguinte">
          <Icon name="redo" />
        </button>
        <button onClick={() => st().seek(total)} title="Fim (End)" aria-label="Fim">
          <Icon name="end" />
        </button>
      </div>
      <div className="tb-vol" title="Volume do master (página Som)">
        <Icon name="sound" />
        <input type="range" min={-24} max={12} step={0.5} value={ms.gain} onPointerDown={() => st().startSlide()} onChange={(e) => st().setMaster({ gain: Number(e.target.value) })} onDoubleClick={() => st().setMaster({ gain: 0 })} aria-label="Volume master" />
        <span>{ms.gain > 0 ? '+' : ''}{ms.gain.toFixed(1)} dB</span>
      </div>
      <Meter master horizontal />

      <div className="spacer" />
      <input
        className="name-input"
        value={draft}
        aria-label="Nome do projeto"
        title="Nome do projeto"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => draft !== name && st().setName(draft)}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      {dirty && <span className="unsaved" title="Alterações por guardar" role="status" aria-label="Alterações por guardar" />}
      <select className="select tb-format" value={preset} aria-label="Formato" title="Formato do vídeo" onChange={(e) => st().setCanvas(e.target.value as CanvasPreset)}>
        {Object.entries(PRESETS).map(([k, v]) => (
          <option key={k} value={k}>
            {v.label}
          </option>
        ))}
      </select>
      <button className="btn ghost icon round" onClick={() => void openProject()} title="Abrir projeto (Ctrl+O)" aria-label="Abrir projeto">
        <Icon name="folder" />
      </button>
      <button className="btn ghost icon round" onClick={() => void importCapcut().catch(() => {})} title="Importar um projeto do CapCut (vídeos, textos, velocidades)" aria-label="Importar projeto do CapCut">
        <Icon name="import" />
      </button>
      <LigacaoButton />
      <div className="ai-switch" role="group" aria-label="Assistente de IA">
        {(['claude', 'gemini', 'gpt'] as const).map((p) => (
          <button
            key={p}
            className={`btn claude-btn${chatOpen && provider === p ? ' on' : ''}${chatRunning && runProvider === p ? ' busy' : ''}`}
            aria-pressed={chatOpen && provider === p}
            onClick={() => useChat.getState().openWith(p)}
            title={`Chat com ${AI_NAMES[p]}: pede edições em português${p === 'claude' ? ' (Ctrl+K)' : ''}`}
          >
            {p === 'claude' && <Icon name="spark" />} {AI_NAMES[p]}
          </button>
        ))}
      </div>
      <div className="tb-undo" role="group" aria-label="Desfazer e refazer">
        <button className="btn ghost icon" disabled={!canUndo} onClick={() => st().undo()} title="Desfazer (Ctrl+Z)" aria-label="Desfazer">
          <Icon name="undo" />
        </button>
        <button className="btn ghost icon" disabled={!canRedo} onClick={() => st().redo()} title="Refazer (Ctrl+Shift+Z)" aria-label="Refazer">
          <Icon name="redo" />
        </button>
      </div>
      <button className="btn" onClick={() => void saveProject()} title="Guardar (Ctrl+S)">
        Guardar
      </button>
      <button className="btn primary" disabled={exporting} onClick={() => void exportVideo().catch(() => {})} title="Exportar MP4 (Ctrl+E)">
        Exportar
      </button>
      <button className="btn ghost icon round" onClick={() => useKeys.getState().setOpen(true)} title="Atalhos de teclado (Ctrl+Alt+K)" aria-label="Atalhos de teclado">
        <Icon name="trimTool" />
      </button>
    </header>
  );
}
