// Cut page (like Resolve's Cut page): fast editing of short vertical reels. A source tape with every
// file of the Média in a row, an overview of the whole edit, a big detail timeline that follows the
// playhead, and big edit buttons: smart insert, append, ripple overwrite, close-up, place on top,
// source overwrite, the long-shot finder, quick review and quick export.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Wave } from './Wave';
import { useEditor } from '../store';
import { dur, end, fmtTime, isText, projectDuration } from '../lib/project';
import { editPoints, mainTrack } from '../lib/tlstyles.js';
import { exportVideo } from '../actions';
import { Icon } from './Icon';
import { MistakesTab } from './MistakesTab';
import { YouTubeTab } from './YouTubeTab';
import { Viewer } from './Viewer';
import { Tiles } from './Tiles';
import { PipelineTab } from './PipelineTab';
import type { Clip } from '../types';

const st = useEditor.getState;
const LONG = 4; // seconds: a shot longer than this is flagged by the finder
const SPAN = 12; // seconds shown by the detail timeline

function run(fn: () => unknown) {
  try {
    const r = fn();
    if (r instanceof Promise) r.catch((e) => st().setStatus((e as Error).message));
  } catch (e) {
    st().setStatus((e as Error).message);
  }
}

/** The clip under the playhead on the main (bottom footage) video track. */
function mainClipAt(t: number): Clip | null {
  const m = mainTrack(st().project);
  return m?.clips.find((c) => t >= c.start && t < end(c)) ?? null;
}

const ACTIONS: { id: string; icon: string; label: string; hint: string; run: () => void }[] = [
  {
    id: 'smart',
    icon: 'insert',
    label: 'Smart insert',
    hint: 'Insere o ficheiro escolhido no corte mais próximo da cabeça de leitura (o resto empurra)',
    run: () =>
      run(() => {
        const s = st();
        const pts = editPoints(s.project);
        const at = pts.reduce((b, x) => (Math.abs(x - s.playhead) < Math.abs(b - s.playhead) ? x : b), pts[0] ?? 0);
        s.editToTimeline('insert', { at, trackId: mainTrack(s.project)?.id });
      }),
  },
  { id: 'append', icon: 'plus', label: 'Append', hint: 'Põe o ficheiro escolhido no fim', run: () => run(() => st().editToTimeline('append', { trackId: mainTrack(st().project)?.id })) },
  {
    id: 'ripple',
    icon: 'replace',
    label: 'Ripple overwrite',
    hint: 'Troca o plano debaixo da cabeça de leitura pelo ficheiro escolhido; a timeline ajusta-se ao novo tamanho',
    run: () =>
      run(() => {
        const s = st();
        const c = mainClipAt(s.playhead);
        if (!c) throw new Error('Não há plano debaixo da cabeça de leitura');
        if (!s.source) throw new Error('Escolhe primeiro um ficheiro na fita de fontes');
        const at = c.start;
        s.deleteClip(c.id, true);
        s.editToTimeline('insert', { at, trackId: mainTrack(s.project)?.id });
      }),
  },
  {
    id: 'closeup',
    icon: 'zoomIn',
    label: 'Close-up',
    hint: 'Aproxima 30 % a partir da cabeça de leitura até ao corte seguinte (no máximo 3 s), como um segundo ângulo',
    run: () =>
      run(() => {
        const s = st();
        const c = mainClipAt(s.playhead);
        if (!c) throw new Error('Não há plano debaixo da cabeça de leitura');
        const t0 = s.playhead;
        const t1 = Math.min(end(c), t0 + 3);
        if (t1 - t0 < 0.4) throw new Error('Pouco tempo até ao corte seguinte');
        if (t0 - c.start > 0.1) s.splitAt(t0, c.id);
        const mid = mainClipAt(t0 + 0.01);
        if (!mid) return;
        if (end(mid) - t1 > 0.1) s.splitAt(t1, mid.id);
        // One keyframe at the start = a fixed framing: 30 % closer, a little higher (faces sit high).
        s.setKeyframe(mid.id, 'zoom', mid.start, 1.3);
        s.setKeyframe(mid.id, 'y', mid.start, -0.06);
        s.select(mid.id);
      }),
  },
  { id: 'top', icon: 'overwrite', label: 'Place on top', hint: 'Põe o ficheiro escolhido na pista de cima, na cabeça de leitura (B-roll)', run: () => run(() => st().editToTimeline('top')) },
  { id: 'source', icon: 'overwrite', label: 'Source overwrite', hint: 'Escreve o ficheiro escolhido por cima, na cabeça de leitura, sem mexer no resto', run: () => run(() => st().editToTimeline('overwrite', { trackId: mainTrack(st().project)?.id })) },
];

/** Size of an element (for thumbnails and waveforms drawn in pixels). */
function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Every video and image of the Média in one row: a click makes it the source of the edit buttons. */
function SourceTape() {
  const media = useEditor((s) => s.project.media);
  const tracks = useEditor((s) => s.project.tracks);
  // How the footage is turned on the timeline (the first clip of that file says it).
  const orientOf = (id: string) => tracks.flatMap((t) => t.clips).find((c) => c.mediaId === id)?.orient;
  const source = useEditor((s) => s.source);
  const list = media.filter((m) => m.kind !== 'audio');
  const total = list.reduce((a, m) => a + Math.max(2, m.duration || 3), 0);
  return (
    <div className="cut-tape" role="listbox" aria-label="Fita de fontes">
      {list.map((m) => (
        <button
          key={m.id}
          role="option"
          aria-selected={source === m.id}
          className={source === m.id ? 'on' : ''}
          style={{ flexGrow: Math.max(2, m.duration || 3) / Math.max(1, total) }}
          onClick={() => st().setSource(m.id)}
          title={`${m.name} · ${fmtTime(m.duration || 0, 30)}`}
        >
          <Tiles thumb={m.thumb} orient={orientOf(m.id)} h={52} w={2400} />
          <span className="cut-name">{m.name}</span>
        </button>
      ))}
      {!list.length && <p className="panel-sub">Importa vídeos (Ctrl+I) para os veres aqui numa só fita.</p>}
    </div>
  );
}

function Overview() {
  const project = useEditor((s) => s.project);
  const playhead = useEditor((s) => s.playhead);
  const total = Math.max(1, projectDuration(project));
  const main = mainTrack(project);
  const ref = useRef<HTMLDivElement>(null);
  const seek = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const go = (x: number) => st().seek(Math.max(0, Math.min(1, (x - r.left) / r.width)) * total);
    go(e.clientX);
    const move = (ev: PointerEvent) => go(ev.clientX);
    const up = () => (removeEventListener('pointermove', move), removeEventListener('pointerup', up));
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  const w0 = Math.max(0, playhead - SPAN / 2);
  return (
    <div className="cut-over" ref={ref} onPointerDown={seek} aria-label="Visão geral da edição">
      <span className="cut-label">Visão geral</span>
      <span className="cut-total">{fmtTime(total, project.canvas.fps)}</span>
      {main?.clips.map((c) => (
        <i key={c.id} className={dur(c) > LONG ? 'long' : ''} style={{ left: `${(c.start / total) * 100}%`, width: `${(dur(c) / total) * 100}%` }} />
      ))}
      <b className="cut-window" style={{ left: `${(w0 / total) * 100}%`, width: `${(SPAN / total) * 100}%` }} />
      <em className="cut-ph" style={{ left: `${(playhead / total) * 100}%` }} />
    </div>
  );
}

/** Detail timeline: SPAN seconds around the playhead, big thumbnails, the sound under it. */
function Detail() {
  const project = useEditor((s) => s.project);
  const playhead = useEditor((s) => s.playhead);
  const selected = useEditor((s) => s.selected);
  const [ref, size] = useSize<HTMLDivElement>();
  const main = mainTrack(project);
  const media = useMemo(() => new Map(project.media.map((m) => [m.id, m])), [project.media]);
  const laneH = { v: Math.max(20, (size.h - 52) * 0.69), a: Math.max(16, (size.h - 52) * 0.3) };
  const sound = project.tracks.find((t) => t.kind === 'audio' && t.of === main?.id) ?? project.tracks.find((t) => t.kind === 'audio');
  const t0 = Math.max(0, playhead - SPAN / 2);
  const pct = (t: number) => `${((t - t0) / SPAN) * 100}%`;
  const scrub = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const x0 = e.clientX;
    const p0 = st().playhead;
    // Dragging moves the film under the fixed playhead, like Resolve's Cut page.
    const move = (ev: PointerEvent) => st().seek(Math.max(0, p0 - ((ev.clientX - x0) / r.width) * SPAN));
    const up = () => (removeEventListener('pointermove', move), removeEventListener('pointerup', up));
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  const lane = (clips: Clip[], kind: 'v' | 'a') =>
    clips
      .filter((c) => end(c) > t0 && c.start < t0 + SPAN && !isText(c))
      .map((c) => {
        const m = c.mediaId ? media.get(c.mediaId) : undefined;
        return (
          <div
            key={c.id}
            className={`cut-clip ${kind}${selected === c.id ? ' sel' : ''}${dur(c) > LONG && kind === 'v' ? ' long' : ''}`}
            style={{ left: pct(c.start), width: `${(dur(c) / SPAN) * 100}%` }}
            onPointerDown={(e) => {
              e.stopPropagation();
              st().select(c.id);
              scrub(e);
            }}
            title={m?.name}
          >
            {kind === 'v' && <Tiles thumb={m?.thumb} orient={c.orient} h={laneH.v} w={(dur(c) / SPAN) * size.w} />}
            {kind === 'a' && m?.peaks && size.w > 0 && <Wave peaks={m.peaks} clip={c} width={Math.max(4, (dur(c) / SPAN) * size.w)} height={laneH.a} color="rgba(110,231,183,0.95)" />}
            {kind === 'v' && <span className="cut-name">{m?.name ?? 'clip'}</span>}
          </div>
        );
      });
  const ticks = [];
  for (let t = Math.ceil(t0); t <= t0 + SPAN; t++) ticks.push(<span key={t} className={`cut-tick${t % 5 === 0 ? ' major' : ''}`} style={{ left: pct(t) }}>{t % 5 === 0 ? fmtTime(t, project.canvas.fps) : ''}</span>);
  return (
    <div className="cut-detail-wrap">
      <div className="cut-heads">
        <div className="cut-head-ruler" />
        <div className="cut-head v">
          <button className={main?.locked ? 'on' : ''} onClick={() => main && st().toggleTrack(main.id, 'locked')} title="Bloquear" aria-label="Bloquear V1">
            <Icon name={main?.locked ? 'lock' : 'unlock'} />
          </button>
          <b>V1</b>
          <button className={main?.hidden ? 'off' : ''} onClick={() => main && st().toggleTrack(main.id, 'hidden')} title="Ver" aria-label="Ver V1">
            <Icon name={main?.hidden ? 'eyeOff' : 'eye'} />
          </button>
        </div>
        <div className="cut-head a">
          <button className={sound?.locked ? 'on' : ''} onClick={() => sound && st().toggleTrack(sound.id, 'locked')} title="Bloquear" aria-label="Bloquear A1">
            <Icon name={sound?.locked ? 'lock' : 'unlock'} />
          </button>
          <b>A1</b>
          <button className={sound?.muted ? 'off' : ''} onClick={() => sound && st().toggleTrack(sound.id, 'muted')} title="Som" aria-label="Som A1">
            <Icon name={sound?.muted ? 'mute' : 'sound'} />
          </button>
        </div>
      </div>
      <div className="cut-detail" ref={ref} onPointerDown={scrub} aria-label="Timeline de detalhe">
        <div className="cut-ruler">{ticks}</div>
        <div className="cut-lane v">{lane(main?.clips ?? [], 'v')}</div>
        <div className="cut-lane a">{lane(sound?.clips ?? [], 'a')}</div>
        <em className="cut-ph fixed" />
        <span className="cut-tc">{fmtTime(playhead, project.canvas.fps)}</span>
      </div>
    </div>
  );
}

function CutActions() {
  const shuttle = useEditor((s) => s.shuttle);
  const playing = useEditor((s) => s.playing);
  const findLong = () => {
    const s = st();
    const main = mainTrack(s.project);
    const longs = (main?.clips ?? []).filter((c) => dur(c) > LONG);
    // Only this finder's own markers go (the Gui's markers stay).
    for (const mk of s.project.markers ?? []) if (mk.label?.startsWith('Plano longo')) s.removeMarker(mk.id);
    for (const c of longs) s.addMarker(c.start, `Plano longo ${dur(c).toFixed(1)} s`, '#ff9f43');
    s.setStatus(longs.length ? `${longs.length} planos com mais de ${LONG} s marcados a laranja (corta-os ou põe B-roll por cima)` : `Nenhum plano com mais de ${LONG} s`);
  };
  const review = () => {
    const s = st();
    if (playing && shuttle === 2) return (s.setShuttle(0), s.setPlaying(false));
    s.setShuttle(2);
    s.setPlaying(true);
  };
  return (
      <div className="cut-actions">
        {ACTIONS.map((a) => (
          <button key={a.id} className="btn cut-btn" onClick={a.run} title={a.hint}>
            <Icon name={a.icon} />
            <span>{a.label}</span>
          </button>
        ))}
        <i className="tl-sep" />
        <button className="btn cut-btn" onClick={findLong} title={`Marca os planos com mais de ${LONG} s`}>
          <Icon name="marker" />
          <span>Planos longos</span>
        </button>
        <button className={`btn cut-btn${playing && shuttle === 2 ? ' on' : ''}`} onClick={review} title="Revê a edição a 2x">
          <Icon name="play" />
          <span>Revisão rápida</span>
        </button>
        <button className="btn primary cut-btn" onClick={() => run(() => exportVideo())} title="Exporta já com as definições da página Entregar">
          <Icon name="export" />
          <span>Exportar rápido</span>
        </button>
      </div>
  );
}

/** Source picker of the top-left box: the file the edit buttons use, with its length. */
function SourcePick() {
  const media = useEditor((s) => s.project.media);
  const source = useEditor((s) => s.source);
  const list = media.filter((m) => m.kind !== 'audio');
  const m = list.find((x) => x.id === source);
  return (
    <div className="cut-src">
      <select className="input" value={source ?? ''} onChange={(e) => st().setSource(e.target.value || null)} aria-label="Fonte">
        <option value="">Fonte</option>
        {list.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
      <span title={m?.name}>{m ? `${m.name} (${fmtTime(m.duration || 0, 30)})` : 'Escolhe um ficheiro na fita'}</span>
    </div>
  );
}

/** The Cut page laid out like the approved mock (docs/design/som-cut-mock.png, bottom half). */
export function CutFull() {
  const [tab, setTab] = useState<'cut' | 'youtube' | 'erros' | 'fazer'>(() => {
    try {
      const t = localStorage.getItem('cinemex.cut.tab');
      return t === 'youtube' || t === 'erros' || t === 'fazer' ? t : 'cut';
    } catch {
      return 'cut';
    }
  });
  const choose = (t: 'cut' | 'youtube' | 'erros' | 'fazer') => {
    setTab(t);
    try {
      localStorage.setItem('cinemex.cut.tab', t);
    } catch {
      /* private mode */
    }
  };
  return (
    <div className="cut-wrap">
      <nav className="pk-tabs cut-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'cut'} className={tab === 'cut' ? 'on' : ''} onClick={() => choose('cut')}>
          Cut
        </button>
        <button role="tab" aria-selected={tab === 'youtube'} className={tab === 'youtube' ? 'on' : ''} onClick={() => choose('youtube')}>
          YouTube
        </button>
        <button role="tab" aria-selected={tab === 'erros'} className={tab === 'erros' ? 'on' : ''} onClick={() => choose('erros')}>
          Erros
        </button>
        <button role="tab" aria-selected={tab === 'fazer'} className={tab === 'fazer' ? 'on' : ''} onClick={() => choose('fazer')}>
          Fazer vídeo
        </button>
      </nav>
      {tab === 'cut' ? <CutMain /> : tab === 'youtube' ? <YouTubeTab /> : tab === 'erros' ? <MistakesTab /> : <PipelineTab />}
    </div>
  );
}

function CutMain() {
  const canvas = useEditor((s) => s.project.canvas);
  return (
    <section className="cut-full" aria-label="Cut">
      <div className="cut-top">
        <SourcePick />
        <SourceTape />
      </div>
      <div className="cut-mid">
        <div className="cut-viewer">
          <span className="cut-badge">{canvas.preset}</span>
          <Viewer />
        </div>
        <div className="cut-right">
          <Overview />
          <Detail />
          <CutActions />
        </div>
      </div>
    </section>
  );
}

/** Older dock panel (kept for saved layouts): the same parts stacked. */
export function CutPanel() {
  return (
    <section className="cut-page" aria-label="Cut">
      <SourceTape />
      <Overview />
      <Detail />
      <CutActions />
    </section>
  );
}
