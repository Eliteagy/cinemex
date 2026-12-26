import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useEditor } from '../store';
import { Player } from '../engine/player';
import { fmtTime, projectDuration } from '../lib/project';
import { Icon } from './Icon';
import { MaskOverlay } from './MaskOverlay';
import { CaptionOverlay } from './CaptionOverlay';
import { CompareOverlay } from './Color';
import { SafeZoneOverlay } from './SafeZoneOverlay';
import { onCompare } from '../engine/glcolor';

/** tools: the full transport (frame steps, stop) with these extra controls on its right.
 *  bare: only the picture (no transport, no empty state): the small monitor of the Sound page. */
export function Viewer({ bare = false, tools }: { bare?: boolean; tools?: ReactNode } = {}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const player = useRef<Player | null>(null);
  const playing = useEditor((s) => s.playing);
  const playhead = useEditor((s) => s.playhead);
  const project = useEditor((s) => s.project);
  const total = projectDuration(project);
  const fps = project.canvas.fps;

  useEffect(() => {
    if (!ref.current) return;
    const p = new Player(
      ref.current,
      () => useEditor.getState(),
      (t) => useEditor.setState({ playhead: t }),
      () => useEditor.getState().setPlaying(false),
    );
    player.current = p;
    return () => p.destroy();
  }, []);
  useEffect(() => player.current?.invalidate(), [project, playhead]);
  useEffect(() => onCompare(() => player.current?.invalidate()), []);
  // Fit the frame inside the stage, keeping the project's aspect ratio.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e!.contentRect.width, h: e!.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const k = box.w && box.h ? Math.min(box.w / project.canvas.w, box.h / project.canvas.h) : 0;

  const s = useEditor.getState;
  return (
    <section className={`viewer${bare ? ' bare' : ''}`} aria-label="Visor">
      <div className="stage" ref={stage}>
        <canvas ref={ref} style={{ width: Math.floor(project.canvas.w * k), height: Math.floor(project.canvas.h * k) }} />
        <MaskOverlay width={Math.floor(project.canvas.w * k)} height={Math.floor(project.canvas.h * k)} />
        <CaptionOverlay width={Math.floor(project.canvas.w * k)} height={Math.floor(project.canvas.h * k)} />
        <CompareOverlay width={Math.floor(project.canvas.w * k)} height={Math.floor(project.canvas.h * k)} />
        <SafeZoneOverlay width={Math.floor(project.canvas.w * k)} height={Math.floor(project.canvas.h * k)} />
        {!total && !bare && (
          <div className="empty">
            <div className="empty-state">
              <span className="orb">
                <Icon name="play" />
              </span>
              <strong>Timeline vazia</strong>
              Importa média e arrasta-a para a timeline, ou pede ao Claude.
            </div>
          </div>
        )}
      </div>
      {!bare && (
      <div className={`transport${tools ? ' full' : ''}`}>
        <div className="timecode now" aria-label="Posição">
          {fmtTime(playhead, fps)}
        </div>
        <button className="btn ghost icon" onClick={() => s().seek(0)} title="Início (Home)" aria-label="Início">
          <Icon name="start" />
        </button>
        {tools && (
          <button className="btn ghost icon" onClick={() => s().seek(Math.max(0, playhead - 1 / fps))} title="Frame anterior (←)" aria-label="Frame anterior">
            <Icon name="stepBack" />
          </button>
        )}
        <button className="play" onClick={() => s().setPlaying(!playing)} title="Reproduzir / pausa (Espaço)" aria-label={playing ? 'Pausa' : 'Reproduzir'}>
          <Icon name={playing ? 'pause' : 'play'} />
        </button>
        {tools && (
          <button className="btn ghost icon" onClick={() => s().seek(Math.min(total, playhead + 1 / fps))} title="Frame seguinte (→)" aria-label="Frame seguinte">
            <Icon name="stepForward" />
          </button>
        )}
        <button className="btn ghost icon" onClick={() => s().seek(total)} title="Fim (End)" aria-label="Fim">
          <Icon name="end" />
        </button>
        <div className="timecode total" aria-label="Duração">
          {fmtTime(total, fps)}
        </div>
        {tools && <div className="tp-tools">{tools}</div>}
      </div>
      )}
    </section>
  );
}
