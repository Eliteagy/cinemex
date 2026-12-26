// Every page laid out like the approved mock (docs/design/app-toda-mock.png): fixed regions instead of
// the old movable dock, made of the panels the app already had (nothing goes away, it only moves).
// Sound and Cut have their own files (SoundFull.tsx, CutPage.tsx).
import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useEditor } from '../store';
import { dur, end, fmtTime, mediaUrl } from '../lib/project';
import { importCapcut, importDialog } from '../actions';
import { Viewer } from './Viewer';
import { Inspector } from './Inspector';
import { Timeline } from './Timeline';
import { MediaBin } from './MediaBin';
import { ColorLooks, ColorPanel } from './Color';
import { FusionInspector, FusionLibrary, NodeEditor } from './Fusion';
import { CaptionList, CaptionStylePanel } from './Captions';
import { DeliverQueue, DeliverSettings } from './Deliver';
import { ShortsPanel } from './Shorts';
import { AiPanel } from './AiPanel';
import { EffectGenPanel } from './EffectGen';
import { EditPacksPanel } from './EditPacks';
import { VoiceGenPanel } from './VoiceGen';
import { FxLibrary } from './FxLibrary';
import { MusicLibrary } from './MusicLibrary';
import { AiVideoGen } from './AiVideoGen';
import { NotesPanel } from './NotesPanel';
import { ImageTools } from './ImageTools';
import { ViralCheck } from './ViralCheck';
import { DeliverContext } from './Dock';
import { Icon } from './Icon';
import { Meter } from './SoundPage';
import { cleanMaster } from '../lib/audiofx.js';
import type { Media } from '../types';

const st = useEditor.getState;

/** A panel with a header strip of tabs (or a title), like the mock's boxes. */
export function Box({ tabs, tab, onTab, title, className = '', children, extra }: { tabs?: [string, string][]; tab?: string; onTab?: (id: string) => void; title?: string; className?: string; children: ReactNode; extra?: ReactNode }) {
  return (
    <section className={`pk-box ${className}`}>
      {(tabs || title || extra) && (
        <header className="pk-head">
          {tabs ? (
            <div className="pk-tabs" role="tablist">
              {tabs.map(([id, label]) => (
                <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => onTab?.(id)}>
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <strong>{title}</strong>
          )}
          {extra}
        </header>
      )}
      <div className="pk-body">{children}</div>
    </section>
  );
}

function useTab<T extends string>(key: string, first: T): [T, (t: T) => void] {
  const [t, setT] = useState<T>(() => {
    try {
      return (localStorage.getItem(`cinemex.tab.${key}`) as T) || first;
    } catch {
      return first;
    }
  });
  const set = (v: T) => {
    setT(v);
    try {
      localStorage.setItem(`cinemex.tab.${key}`, v);
    } catch {
      /* no storage */
    }
  };
  return [t, set];
}

/** How a file is turned on the timeline (footage shot sideways): its first clip says it. */
function useOrient(mediaId: string | null | undefined) {
  const tracks = useEditor((s) => s.project.tracks);
  return useMemo(() => tracks.flatMap((t) => t.clips).find((c) => c.mediaId === mediaId)?.orient ?? 0, [tracks, mediaId]);
}

/** Source viewer: the file chosen in the Média (the source of the edit buttons), with its own transport. */
export function SourceViewer() {
  const media = useEditor((s) => s.project.media);
  const source = useEditor((s) => s.source);
  const m = media.find((x) => x.id === source) ?? null;
  const orient = useOrient(m?.id);
  const ref = useRef<HTMLVideoElement>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    setT(0);
    setPlaying(false);
  }, [m?.id]);
  const d = m?.duration || 0;
  const fps = m?.fps || 30;
  const side = orient === 90 || orient === 270;
  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    if (v.paused) void v.play().then(() => setPlaying(true));
    else (v.pause(), setPlaying(false));
  };
  return (
    <Box className="pk-src" title="Fonte" extra={<span className="pk-meta">{m ? `${m.name} · ${fmtTime(d, fps)}` : 'Escolhe um ficheiro na Média'}</span>}>
      <div className="pk-src-stage">
        {m && m.kind !== 'audio' && m.kind !== 'image' && (
          <video ref={ref} src={mediaUrl(m.path)} style={side ? { transform: `rotate(${orient === 90 ? -90 : 90}deg)`, width: 'auto', height: '100%', maxWidth: 'none', aspectRatio: '16 / 9' } : undefined} onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onEnded={() => setPlaying(false)} muted={false} />
        )}
        {m && m.kind === 'image' && <img src={mediaUrl(m.path)} alt="" />}
        {m && m.kind === 'audio' && <Icon name="sound" className="icon pk-src-audio" />}
        {!m && <p className="panel-sub">Um clique num ficheiro mostra-o aqui.</p>}
      </div>
      <input className="pk-scrub" type="range" min={0} max={Math.max(0.01, d)} step={1 / fps} value={t} onChange={(e) => ref.current && (ref.current.currentTime = Number(e.target.value))} aria-label="Posição na fonte" disabled={!m || m.kind === 'image'} />
      <div className="pk-src-tp">
        <span>{fmtTime(t, fps)}</span>
        <button onClick={() => ref.current && (ref.current.currentTime = 0)} aria-label="Início da fonte">
          <Icon name="start" />
        </button>
        <button className="play" onClick={toggle} aria-label={playing ? 'Pausa' : 'Reproduzir fonte'} disabled={!m}>
          <Icon name={playing ? 'pause' : 'play'} />
        </button>
        <button onClick={() => ref.current && (ref.current.currentTime = d)} aria-label="Fim da fonte">
          <Icon name="end" />
        </button>
        <button onClick={() => m && st().editToTimeline('insert')} disabled={!m} title="Insert na timeline (F9)">
          <Icon name="insert" />
        </button>
        <button onClick={() => m && st().editToTimeline('overwrite')} disabled={!m} title="Overwrite na timeline (F10)">
          <Icon name="overwrite" />
        </button>
      </div>
    </Box>
  );
}

// ------------------------------------------------------------------ Média
type Folder = 'all' | 'video' | 'audio' | 'image' | 'recent' | 'used' | 'fx' | 'music' | 'imgtools' | 'aivideo';
const KINDS: [Folder, string, (m: Media) => boolean][] = [
  ['video', 'Vídeos', (m) => m.kind === 'video'],
  ['audio', 'Músicas e áudio', (m) => m.kind === 'audio'],
  ['image', 'Imagens', (m) => m.kind === 'image'],
];

function MediaGrid({ folder }: { folder: Folder }) {
  const media = useEditor((s) => s.project.media);
  const tracks = useEditor((s) => s.project.tracks);
  const source = useEditor((s) => s.source);
  const [q, setQ] = useState('');
  const [list, setList] = useTab<'grid' | 'list'>('media.view', 'grid');
  const used = useMemo(() => new Set(tracks.flatMap((t) => t.clips.map((c) => c.mediaId))), [tracks]);
  // Footage shot sideways: the thumbnail is turned like the clips on the timeline.
  const orient = useMemo(() => new Map(tracks.flatMap((t) => t.clips).filter((c) => c.orient).map((c) => [c.mediaId, c.orient!])), [tracks]);
  const shown = media.filter((m) => {
    if (q && !m.name.toLowerCase().includes(q.toLowerCase())) return false;
    if (folder === 'all' || folder === 'recent') return true;
    if (folder === 'used') return used.has(m.id);
    return KINDS.find(([k]) => k === folder)?.[2](m) ?? true;
  });
  const items = folder === 'recent' ? [...shown].reverse().slice(0, 24) : shown;
  return (
    <section className="pk-box pk-grid">
      <header className="pk-head">
        <div className="pk-tabs" role="radiogroup" aria-label="Vista">
          <button className={list === 'grid' ? 'on' : ''} onClick={() => setList('grid')} aria-label="Grelha" title="Grelha">
            <Icon name="overwrite" />
          </button>
          <button className={list === 'list' ? 'on' : ''} onClick={() => setList('list')} aria-label="Lista" title="Lista">
            <Icon name="captions" />
          </button>
        </div>
        <input className="input pk-search" placeholder="Buscar média…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar média" />
      </header>
      <div className={`pk-body pk-thumbs${list === 'list' ? ' list' : ''}`}>
        {items.map((m) => (
          <button
            key={m.id}
            className={`pk-thumb${source === m.id ? ' on' : ''}`}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('application/x-ec-media', m.id);
              e.dataTransfer.effectAllowed = 'copy';
            }}
            onClick={() => st().setSource(m.id)}
            onDoubleClick={() => st().addClip(m.id)}
            title={`${m.name} · duplo clique: põe no fim da timeline`}
          >
            <span className={`pk-pic${orient.get(m.id) === 90 || orient.get(m.id) === 270 ? ` side r${orient.get(m.id)}` : ''}`} style={m.thumb && !orient.get(m.id) ? { backgroundImage: `url(${m.thumb})` } : undefined}>
              {m.thumb && orient.get(m.id) ? <img src={m.thumb} alt="" /> : null}
              {!m.thumb && <Icon name={m.kind === 'audio' ? 'sound' : 'import'} />}
              <em>{fmtTime(m.duration || 0, m.fps || 30)}</em>
            </span>
            <span className="pk-name">
              <Icon name={m.kind === 'audio' ? 'sound' : m.kind === 'image' ? 'overwrite' : 'play'} /> {m.name}
            </span>
          </button>
        ))}
        {!items.length && (
          <div className="pk-empty">
            <p>Sem ficheiros aqui.</p>
            <button className="btn primary" onClick={() => void importDialog()}>
              Importar
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function Metadata() {
  const media = useEditor((s) => s.project.media);
  const source = useEditor((s) => s.source);
  const markers = useEditor((s) => s.project.markers);
  const m = media.find((x) => x.id === source) ?? null;
  const [tab, setTab] = useTab<'meta' | 'markers' | 'shorts' | 'ia'>('media.meta', 'meta');
  const rows: [string, string][] = m
    ? [
        ['Nome', m.name],
        ['Caminho', m.path],
        ['Duração', fmtTime(m.duration || 0, m.fps || 30)],
        ['Resolução', m.width && m.height ? `${m.width} × ${m.height}` : '—'],
        ['FPS', m.fps ? String(Math.round(m.fps * 1000) / 1000) : '—'],
        ['Tipo', m.kind === 'video' ? 'Vídeo' : m.kind === 'audio' ? 'Áudio' : 'Imagem'],
        ['Áudio', m.hasAudio ? 'Sim' : 'Não'],
        ['Transcrição', m.transcript?.length ? `${m.transcript.length} palavras` : 'Ainda não'],
      ]
    : [];
  return (
    <Box
      className="pk-meta-box"
      tabs={[
        ['meta', 'Metadados'],
        ['markers', 'Marcadores'],
        ['shorts', 'Shorts'],
        ['ia', 'IA'],
      ]}
      tab={tab}
      onTab={(t) => setTab(t as typeof tab)}
    >
      {tab === 'meta' &&
        (m ? (
          <dl className="pk-dl">
            {rows.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd title={v}>{v}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="panel-sub">Escolhe um ficheiro para ver os dados.</p>
        ))}
      {tab === 'markers' && (
        <ul className="pk-markers">
          {(markers ?? []).filter((mk) => !mk.beat).map((mk) => (
            <li key={mk.id}>
              <button onClick={() => st().seek(mk.t)}>
                <i style={{ background: mk.color ?? 'var(--accent)' }} /> {fmtTime(mk.t, 30)} · {mk.label ?? 'Marcador'}
              </button>
            </li>
          ))}
          {!(markers ?? []).some((mk) => !mk.beat) && <p className="panel-sub">Sem marcadores (M na timeline).</p>}
        </ul>
      )}
      {tab === 'shorts' && <ShortsPanel />}
      {tab === 'ia' && <AiPanel />}
    </Box>
  );
}

export function MediaPage() {
  const media = useEditor((s) => s.project.media);
  const markers = useEditor((s) => s.project.markers);
  const tracks = useEditor((s) => s.project.tracks);
  const [folder, setFolder] = useTab<Folder>('media.folder', 'all');
  const used = new Set(tracks.flatMap((t) => t.clips.map((c) => c.mediaId)));
  const F = ({ id, label, n, icon, sub }: { id: Folder; label: string; n?: number; icon: string; sub?: boolean }) => (
    <button className={`pk-folder${folder === id ? ' on' : ''}${sub ? ' sub' : ''}`} onClick={() => setFolder(id)}>
      <Icon name={icon} /> {label}
      {n !== undefined && <em>({n})</em>}
    </button>
  );
  return (
    <div className="pk-page pk-media">
      <aside className="pk-box pk-tree">
        <div className="pk-import">
          <button className="btn primary" onClick={() => void importDialog()} title="Importar ficheiros (Ctrl+I)">
            <Icon name="import" /> Importar
          </button>
          <button className="btn primary pk-more" onClick={() => void importCapcut().catch(() => {})} title="Importar um projeto do CapCut" aria-label="Importar do CapCut">
            ▾
          </button>
        </div>
        <p className="pk-group">Média</p>
        <F id="all" label="Projeto" n={media.length} icon="folder" />
        {KINDS.map(([k, label, test]) => (
          <F key={k} id={k} label={label} n={media.filter(test).length} icon="folder" sub />
        ))}
        <F id="fx" label="Efeitos e geradores" icon="spark" sub />
        <F id="music" label="Música" icon="sound" sub />
        <F id="aivideo" label="Vídeo IA" icon="spark" sub />
        <F id="imgtools" label="Ferramentas de imagem" icon="color" sub />
        <p className="pk-group">Favoritos</p>
        <F id="recent" label="Uso recente" icon="redo" />
        <F id="used" label="Na timeline" n={media.filter((m) => used.has(m.id)).length} icon="play" />
        <button className="pk-folder" onClick={() => st().setPage('edit')}>
          <Icon name="marker" /> Marcadores <em>({(markers ?? []).filter((m) => !m.beat).length})</em>
        </button>
      </aside>
      {folder === 'imgtools' ? (
        <section className="pk-box pk-grid">
          <header className="pk-head">
            <strong>Ferramentas de imagem</strong>
          </header>
          <div className="pk-body">
            <ImageTools />
          </div>
        </section>
      ) : folder === 'aivideo' ? (
        <section className="pk-box pk-grid">
          <header className="pk-head">
            <strong>Vídeo IA</strong>
          </header>
          <div className="pk-body">
            <AiVideoGen />
          </div>
        </section>
      ) : folder === 'music' ? (
        <section className="pk-box pk-grid">
          <header className="pk-head">
            <strong>Biblioteca de música</strong>
          </header>
          <div className="pk-body">
            <MusicLibrary />
          </div>
        </section>
      ) : folder === 'fx' ? (
        <section className="pk-box pk-grid">
          <header className="pk-head">
            <strong>Efeitos e geradores</strong>
          </header>
          <div className="pk-body">
            <FxLibrary />
          </div>
        </section>
      ) : (
        <MediaGrid folder={folder} />
      )}
      <div className="pk-media-bottom">
        <SourceViewer />
        <Metadata />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Editar
/** Where the big viewer sits on the Editar page (the Gui's choice, remembered). */
type EditLayout = 'estudio' | 'esquerda' | 'direita' | 'cima';
const LAYOUTS: [EditLayout, string, string][] = [
  ['estudio', '▦', 'Estúdio: média, visor e ajustes, timeline em baixo'],
  ['esquerda', '◧', 'Visor grande à esquerda'],
  ['direita', '◨', 'Visor grande à direita'],
  ['cima', '⬒', 'Visor em cima (vertical)'],
];

/** Sizes of the Editar page's regions (fractions), per layout: col = the viewer's width (the
 * timeline's width when the viewer is on top; the media panel's in Estúdio), row = the panel's height
 * (the viewer's when on top), right = the inspector's width (Estúdio only). */
const SPLIT_DEFAULT: Record<EditLayout, Split> = { estudio: { col: 0.255, row: 0.535, right: 0.23 }, esquerda: { col: 0.425, row: 0.5 }, direita: { col: 0.425, row: 0.5 }, cima: { col: 0.72, row: 0.56 } };
const clampF = (v: number) => Math.max(0.15, Math.min(0.85, v));
type Split = { col: number; row: number; right?: number };
function useSplit(layout: EditLayout): [Split, (p: Partial<Split>) => void, () => void] {
  const key = `cinemex.edit.split.${layout}`;
  const read = (): Split => {
    try {
      const j = JSON.parse(localStorage.getItem(key) || 'null');
      if (j && Number.isFinite(j.col) && Number.isFinite(j.row)) return { col: clampF(j.col), row: clampF(j.row), right: Number.isFinite(j.right) ? clampF(j.right) : SPLIT_DEFAULT[layout].right };
    } catch {
      /* private mode */
    }
    return SPLIT_DEFAULT[layout];
  };
  const [v, setV] = useState<Split>(read);
  useEffect(() => setV(read()), [layout]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (n: Split) => {
    try {
      localStorage.setItem(key, JSON.stringify(n));
    } catch {
      /* private mode */
    }
  };
  const set = (p: Partial<Split>) =>
    setV((o) => {
      const n: Split = { col: clampF(p.col ?? o.col), row: clampF(p.row ?? o.row), right: clampF(p.right ?? o.right ?? 0.23) };
      // Estúdio: the two side panels never squeeze the viewer below a third of the page.
      if (layout === 'estudio' && n.col + n.right! > 0.66) return o;
      save(n);
      return n;
    });
  const reset = () => {
    setV(SPLIT_DEFAULT[layout]);
    save(SPLIT_DEFAULT[layout]);
  };
  return [v, set, reset];
}

/** Drag bars between the regions (like DaVinci): drag to resize, double-click to reset. */
function Splitters({ layout, split, set, reset, root }: { layout: EditLayout; split: Split; set: (p: Partial<Split>) => void; reset: () => void; root: React.RefObject<HTMLDivElement | null> }) {
  const start = (axis: 'col' | 'row' | 'right') => (e: React.PointerEvent) => {
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    document.body.classList.add(axis === 'row' ? 'resizing-row' : 'resizing-col');
    const move = (ev: PointerEvent) => {
      const r = root.current?.getBoundingClientRect();
      if (!r) return;
      const fx = (ev.clientX - r.left) / r.width;
      const fy = (ev.clientY - r.top) / r.height;
      if (axis === 'right') set({ right: 1 - fx });
      else if (axis === 'col') set({ col: layout === 'direita' ? 1 - fx : fx });
      else set({ row: fy });
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      document.body.classList.remove('resizing-col', 'resizing-row');
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  };
  const pc = (v: number) => `${v * 100}%`;
  const { col, row } = split;
  // Vertical bar (between the side columns) and horizontal bar (inside the side that is split).
  const vx = layout === 'direita' ? 1 - col : col;
  const v = layout === 'estudio' ? { left: pc(col), top: 0, height: pc(row) } : layout === 'cima' ? { left: pc(col), top: pc(row), bottom: 0 } : { left: pc(vx), top: 0, bottom: 0 };
  const h = layout === 'esquerda' ? { left: pc(col), right: 0, top: pc(row) } : layout === 'direita' ? { left: 0, right: pc(col), top: pc(row) } : { left: 0, right: 0, top: pc(row) };
  return (
    <>
      <div className="pk-split v" style={v} onPointerDown={start('col')} onDoubleClick={reset} title="Arrasta para mudar a largura (duplo clique: repor)" role="separator" aria-orientation="vertical" />
      {layout === 'estudio' && <div className="pk-split v" style={{ left: pc(1 - (split.right ?? 0.23)), top: 0, height: pc(row) }} onPointerDown={start('right')} onDoubleClick={reset} title="Arrasta para mudar a largura (duplo clique: repor)" role="separator" aria-orientation="vertical" />}
      <div className="pk-split h" style={h} onPointerDown={start('row')} onDoubleClick={reset} title="Arrasta para mudar a altura (duplo clique: repor)" role="separator" aria-orientation="horizontal" />
    </>
  );
}

type EditPanel = 'inspector' | 'media' | 'fonte' | 'notes' | 'ia' | 'effects' | 'packs' | 'voice';
const EDIT_PANELS: [EditPanel, string][] = [
  ['inspector', 'Inspetor'],
  ['media', 'Média'],
  ['fonte', 'Fonte'],
  ['notes', 'Notas'],
  ['effects', 'Efeitos'],
  ['ia', 'IA'],
  ['packs', 'Pacotes'],
  ['voice', 'Voz'],
];
function EditPanelBody({ tab }: { tab: EditPanel }) {
  if (tab === 'media') return <MediaBin />;
  if (tab === 'fonte') return <SourceViewer />;
  if (tab === 'notes') return <NotesPanel />;
  if (tab === 'effects') return <EffectGenPanel />;
  if (tab === 'ia') return <AiPanel />;
  if (tab === 'packs') return <EditPacksPanel />;
  if (tab === 'voice') return <VoiceGenPanel />;
  return <Inspector />;
}

function LayoutSwitch({ layout, set }: { layout: EditLayout; set: (l: EditLayout) => void }) {
  return (
    <div className="pk-layout" role="radiogroup" aria-label="Posição do visor">
      {LAYOUTS.map(([k, icon, label]) => (
        <button key={k} role="radio" aria-checked={layout === k} className={layout === k ? 'on' : ''} title={label} aria-label={label} onClick={() => set(k)}>
          {icon}
        </button>
      ))}
    </div>
  );
}

/** Master level beside the viewer, with its dB scale (Estúdio layout). */
function LevelColumn() {
  return (
    <section className="pk-box pk-level" title="Nível do som" aria-label="Nível do som">
      <div className="lv-lr" aria-hidden="true">
        <span>L</span>
        <span>R</span>
      </div>
      <div className="lv-body">
        <Meter master big />
        <div className="lv-scale" aria-hidden="true">
          {[0, -6, -12, -18, -24, -30, -36, -42, -48, -54, -60].map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
      </div>
    </section>
  );
}

function StopButton() {
  return (
    <button className="btn ghost icon" onClick={() => (st().setPlaying(false), st().seek(0))} title="Parar" aria-label="Parar">
      <Icon name="stop" />
    </button>
  );
}

function MasterVolume() {
  const gain = useEditor((s) => cleanMaster(s.project.master).gain);
  return (
    <div className="tb-vol" title="Volume do master (duplo clique: 0 dB)">
      <Icon name="sound" />
      <input type="range" min={-24} max={12} step={0.5} value={gain} onPointerDown={() => st().startSlide()} onChange={(e) => st().setMaster({ gain: Number(e.target.value) })} onDoubleClick={() => st().setMaster({ gain: 0 })} aria-label="Volume master" />
    </div>
  );
}

export function EditPage() {
  const [tab, setTab] = useTab<EditPanel>('edit.right', 'inspector');
  const [left, setLeft] = useTab<EditPanel>('edit.left', 'media');
  const [layout, setLayout] = useTab<EditLayout>('edit.layout', 'estudio');
  const [split, setSplit, resetSplit] = useSplit(layout);
  useEffect(() => {
    const on = (e: Event) => setLayout((e as CustomEvent<EditLayout>).detail);
    window.addEventListener('cinemex:layout', on);
    return () => window.removeEventListener('cinemex:layout', on);
  }, [setLayout]);
  const root = useRef<HTMLDivElement>(null);
  const fr = (a: number) => `minmax(0, ${a}fr) minmax(0, ${1 - a}fr)`;
  if (layout === 'estudio') {
    const right = split.right ?? 0.23;
    return (
      <div ref={root} className="pk-page pk-edit lay-estudio" style={{ gridTemplateColumns: `minmax(0, ${split.col}fr) 62px minmax(0, ${1 - split.col - right}fr) minmax(0, ${right}fr)`, gridTemplateRows: fr(split.row) }}>
        <Splitters layout={layout} split={split} set={setSplit} reset={resetSplit} root={root} />
        <Box className="pk-left" tabs={EDIT_PANELS.slice(1)} tab={left} onTab={(t) => setLeft(t as EditPanel)}>
          <EditPanelBody tab={left === 'inspector' ? 'media' : left} />
        </Box>
        <LevelColumn />
        <Box className="pk-viewer">
          <Viewer
            tools={
              <>
                <StopButton />
                <MasterVolume />
                <LayoutSwitch layout={layout} set={setLayout} />
              </>
            }
          />
        </Box>
        <Box className="pk-right">
          <Inspector />
        </Box>
        <div className="pk-bottom">
          <Timeline roomy />
        </div>
      </div>
    );
  }
  const grid =
    layout === 'cima'
      ? { gridTemplateColumns: fr(split.col), gridTemplateRows: fr(split.row) }
      : { gridTemplateColumns: layout === 'direita' ? fr(1 - split.col) : fr(split.col), gridTemplateRows: fr(split.row) };
  return (
    <div ref={root} className={`pk-page pk-edit lay-${layout}`} style={grid}>
      <Splitters layout={layout} split={split} set={setSplit} reset={resetSplit} root={root} />
      <Box
        className="pk-viewer"
        title="Timeline"
        extra={
          <>
            <TimelineName />
            <LayoutSwitch layout={layout} set={setLayout} />
          </>
        }
      >
        <Viewer
          tools={
            <>
              <Meter master horizontal />
              <StopButton />
                <MasterVolume />
            </>
          }
        />
      </Box>
      <Box
        className="pk-right"
        tabs={EDIT_PANELS}
        tab={tab}
        onTab={(t) => setTab(t as EditPanel)}
      >
        <EditPanelBody tab={tab} />
      </Box>
      <div className="pk-bottom">
        <Timeline />
      </div>
    </div>
  );
}
function TimelineName() {
  const name = useEditor((s) => s.project.name);
  const fps = useEditor((s) => s.project.canvas.fps || 30);
  const total = useEditor((s) => s.project.tracks.reduce((e, t) => Math.max(e, ...t.clips.map((c) => end(c))), 0));
  return (
    <span className="pk-meta">
      {name} · {fmtTime(total, fps)}
    </span>
  );
}

// ------------------------------------------------------------------ Fusion
/** Keyframes of the chosen clip's Fusion nodes, one row per animated setting (like Fusion's spline strip). */
function FusionKeys() {
  const project = useEditor((s) => s.project);
  const selected = useEditor((s) => s.selected);
  const playhead = useEditor((s) => s.playhead);
  const clip = project.tracks.flatMap((t) => t.clips).find((c) => c.id === selected) ?? project.tracks.flatMap((t) => t.clips).find((c) => c.fusion && playhead >= c.start && playhead < end(c));
  const rows = (clip?.fusion?.nodes ?? []).flatMap((n) => Object.entries(n.k ?? {}).filter(([, l]) => l?.length).map(([p, l]) => ({ node: n.type, p, keys: l!.map((k) => k.t) })));
  const d = clip ? dur(clip) : 1;
  return (
    <Box className="pk-keys" title="Keyframes" extra={<span className="pk-meta">{clip ? `${rows.length} definições animadas` : 'Escolhe um clip com nós'}</span>}>
      <div className="pk-keyrows">
        {rows.map((r, i) => (
          <div key={i} className="pk-keyrow">
            <span>
              {r.node} · {r.p}
            </span>
            <div className="pk-keyline">
              {r.keys.map((t, j) => (
                <i key={j} style={{ left: `${(t / d) * 100}%` }} onClick={() => clip && st().seek(clip.start + t)} title={`${t.toFixed(2)} s`} />
              ))}
              {clip && <b style={{ left: `${Math.max(0, Math.min(1, (playhead - clip.start) / d)) * 100}%` }} />}
            </div>
          </div>
        ))}
        {!rows.length && <p className="panel-sub">Sem definições animadas. No inspetor do nó, o losango põe keyframes.</p>}
      </div>
    </Box>
  );
}

export function FusionPage() {
  const [tab, setTab] = useTab<'inspector' | 'nodes'>('fusion.right', 'inspector');
  return (
    <div className="pk-page pk-fusion">
      <Box className="pk-viewer" title="Visor">
        <Viewer />
      </Box>
      <Box className="pk-nodes" title="Nós">
        <NodeEditor />
      </Box>
      <Box
        className="pk-right"
        tabs={[
          ['inspector', 'Inspetor'],
          ['nodes', 'Ferramentas'],
        ]}
        tab={tab}
        onTab={(t) => setTab(t as typeof tab)}
      >
        {tab === 'inspector' ? <FusionInspector /> : <FusionLibrary />}
      </Box>
      <div className="pk-bottom">
        <FusionKeys />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Cor
/** Clips of the timeline in order, numbered, with thumbnails (like Resolve's clip strip on the Color page). */
function ClipStrip() {
  const project = useEditor((s) => s.project);
  const selected = useEditor((s) => s.selected);
  const playhead = useEditor((s) => s.playhead);
  const media = useMemo(() => new Map(project.media.map((m) => [m.id, m])), [project.media]);
  const clips = project.tracks
    .filter((t) => t.kind === 'video')
    .flatMap((t) => t.clips.filter((c) => c.mediaId && media.get(c.mediaId)?.kind !== 'audio'))
    .sort((a, b) => a.start - b.start);
  return (
    <div className="pk-strip" role="listbox" aria-label="Clips">
      {clips.map((c, i) => {
        const m = media.get(c.mediaId!);
        const on = selected === c.id || (!selected && playhead >= c.start && playhead < end(c));
        const side = c.orient === 90 || c.orient === 270;
        return (
          <button key={c.id} role="option" aria-selected={on} className={`pk-clip${on ? ' on' : ''}`} onClick={() => (st().select(c.id), st().seek(c.start))} title={m?.name}>
            <span className="pk-clipimg">
              {m?.thumb && <img src={m.thumb} alt="" style={side ? { transform: `rotate(${c.orient === 90 ? -90 : 90}deg)`, width: '62%', height: 'auto' } : undefined} />}
              <b>{String(i + 1).padStart(2, '0')}</b>
            </span>
            <span className="pk-name">{m?.name}</span>
          </button>
        );
      })}
      {!clips.length && <p className="panel-sub">Sem clips de vídeo na timeline.</p>}
    </div>
  );
}

export function ColorPage() {
  return (
    <div className="pk-page pk-color">
      <Box className="pk-viewer" title="Antes | Depois">
        <Viewer />
      </Box>
      <Box className="pk-right" title="Correção de cor">
        <ColorPanel />
      </Box>
      <Box className="pk-scopes" title="Histograma e looks">
        <ColorLooks />
      </Box>
      <div className="pk-bottom">
        <ClipStrip />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Legendas
export function CaptionsPage() {
  return (
    <div className="pk-page pk-captions">
      <Box className="pk-left" title="Legendas">
        <CaptionList />
      </Box>
      <Box className="pk-viewer" title="Visor">
        <Viewer />
      </Box>
      <Box className="pk-right" title="Estilo">
        <CaptionStylePanel />
      </Box>
      <div className="pk-bottom">
        <Timeline />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Entregar
function DeliverRight({ done }: { done: Parameters<typeof DeliverQueue>[0]['items'] }) {
  const [tab, setTab] = useTab<'queue' | 'viral'>('deliver.right', 'queue');
  return (
    <Box
      className="pk-right"
      tabs={[
        ['queue', 'Fila de renderização'],
        ['viral', 'Verificar viral'],
      ]}
      tab={tab}
      onTab={(t) => setTab(t as 'queue' | 'viral')}
    >
      {tab === 'queue' ? <DeliverQueue items={done} /> : <ViralCheck />}
    </Box>
  );
}

export function DeliverPage() {
  const { done, add } = useContext(DeliverContext);
  return (
    <div className="pk-page pk-deliver">
      <Box className="pk-left" title="Configurações de renderização">
        <DeliverSettings onDone={add} />
      </Box>
      <Box className="pk-viewer" title="Visor">
        <Viewer />
      </Box>
      <DeliverRight done={done} />
    </div>
  );
}
