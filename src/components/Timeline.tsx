import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { TL_KINDS, savedTlColors, waveTint } from '../lib/accent';
import { createPortal } from 'react-dom';
import { useEditor } from '../store';
import { dur, end, fmtTime, isText, projectDuration, r3, speedOf } from '../lib/project';
import { Wave } from './Wave';
import type { Clip, Track } from '../types';
import { Icon } from './Icon';
import { peerColor, useCollab } from '../collab';
import { GENERATORS, hasPicture, isGen } from '../lib/generators.js';
import type { GenKind } from '../types';
import * as ED from '../lib/edit.js';
import type { EditMode } from '../lib/edit.js';
import * as TL from '../lib/tlstyles.js';
import type { TlStyle } from '../lib/tlstyles.js';
import { useTl } from '../tlstyle';
import { afterEdit } from '../keys';
import { MUSIC_DRAG, SFX_DRAG, addMusicFile, addSfx, freezeFrame } from '../actions';
import { AeTimeline } from './AeTimeline';
import { Tiles } from './Tiles';
import { cleanGainKeys } from '../lib/audiofx.js';

const RANK: Record<string, number> = { text: 0, video: 1, audio: 2 };
const SNAP_PX = 8;

/** Tracks top to bottom on screen: text, then video (top layer first), then audio. */
function screenOrder(tracks: Track[]) {
  return tracks
    .map((t, i) => ({ t, i }))
    .sort((a, b) => RANK[a.t.kind]! - RANK[b.t.kind]! || (a.t.kind === 'video' ? b.i - a.i : a.i - b.i))
    .map((x) => x.t);
}

/** Colour role of a track: video, captions (text), the sound of a video track (voice), music or
 *  sound effects (any other audio track after the first one, or one named like an effects track). */
function roleOf(t: Track, tracks: Track[]) {
  // A video track with nothing but texts (captions, titles, graphics) gets the captions colour.
  if (t.kind !== 'audio') return t.clips.length && t.clips.every(isText) ? 'text' : 'video';
  if (t.of) return 'voice';
  if (/efeit|sfx|\bfx\b|som/i.test(t.name)) return 'fx';
  if (/m[uú]sica|music/i.test(t.name)) return 'music';
  return tracks.filter((x) => x.kind === 'audio' && !x.of)[0] === t ? 'music' : 'fx';
}

/** Waveform colour of each audio role: a light tint of that role's colour (Definições > Cores da timeline). */
function waveColors(): Record<string, string> {
  const c = savedTlColors();
  const def = Object.fromEntries(TL_KINDS.map((t) => [t.k, t.def]));
  return { voice: waveTint(c.voice || def.voice!), fx: waveTint(c.fx || def.fx!), music: waveTint(c.music || def.music!) };
}

type Drag = { kind: 'move' | 'left' | 'right'; id: string; x0: number; start: number; in: number; out: number; speed: number; trackKind: string };
/** Trim tool drag: the edit is applied bit by bit (each op returns how far it really went). */
type TrimDrag = { op: 'ripple' | 'roll' | 'slip' | 'slide'; id: string; edge: 'left' | 'right'; x0: number; applied: number };

/** Icon of each track role in the Estúdio timeline. */
const ROLE_ICON: Record<string, string> = { text: 'text', video: 'video', voice: 'mic', music: 'note', fx: 'wave' };

const FLAGS = ['#f2c14e', '#ff6b6b', '#4f8ef7', '#2fcb8a', '#b48cff'];
const EDITS: [EditMode, string, string, string][] = [
  ['insert', 'insert', 'Insert: empurra o resto para a frente (F9)', 'Insert'],
  ['overwrite', 'overwrite', 'Overwrite: põe por cima do que lá está (F10)', 'Overwrite'],
  ['replace', 'replace', 'Replace: troca o clip na cabeça de leitura, mesmo sítio e duração (F11)', 'Replace'],
];

type Menu = { x: number; y: number; trackId: string | null };

/** Ruler timecode like Resolve: HH:MM:SS:FF. */
const rulerTc = (t: number, fps: number) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(t / 3600))}:${p(Math.floor((t % 3600) / 60))}:${p(Math.floor(t % 60))}:${p(Math.floor((t % 1) * fps))}`;
};

/**
 * Clip gain line of the Sound page (Fairlight's volume curve): click the line to add a point, drag a
 * point up/down (dB) and sideways (time), right-click a point to remove it. +6 dB at the top, -36 at the bottom.
 */
export function GainLine({ clip, w, h, zoom }: { clip: Clip; w: number; h: number; zoom: number }) {
  const d = dur(clip);
  const keys = cleanGainKeys(clip.gainKeys, d);
  const shown = keys.length ? keys : [{ t: 0, db: 0 }, { t: d, db: 0 }];
  const y = (db: number) => ((6 - Math.max(-36, Math.min(6, db))) / 42) * h;
  const dbAt = (py: number) => Math.round(Math.max(-60, Math.min(6, 6 - (py / h) * 42)) * 2) / 2;
  const st = useEditor.getState;
  const drag = (e: React.PointerEvent, idx: number, list: { t: number; db: number }[]) => {
    e.stopPropagation();
    e.preventDefault();
    if (e.button !== 0) return;
    const box = (e.currentTarget as SVGElement).ownerSVGElement?.getBoundingClientRect() ?? (e.currentTarget as SVGElement).getBoundingClientRect();
    st().startSlide();
    const move = (ev: PointerEvent) => {
      const next = list.map((k) => ({ ...k }));
      next[idx] = { t: Math.max(0, Math.min(d, (ev.clientX - box.left) / zoom)), db: dbAt(ev.clientY - box.top) };
      st().setGainKeys(clip.id, next);
    };
    const up = () => (removeEventListener('pointermove', move), removeEventListener('pointerup', up));
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  const add = (e: React.PointerEvent<SVGPolylineElement>) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const box = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
    const t = Math.max(0, Math.min(d, (e.clientX - box.left) / zoom));
    const base = keys.length ? keys : [{ t: 0, db: 0 }, { t: d, db: 0 }];
    const list = [...base, { t, db: dbAt(e.clientY - box.top) }].sort((a, b) => a.t - b.t);
    st().setGainKeys(clip.id, list);
    drag(e, list.findIndex((k) => k.t === t), list);
  };
  return (
    <svg className="gain-line" width={w} height={h} aria-label="Linha de volume do clip">
      <polyline points={shown.map((k) => `${k.t * zoom},${y(k.db)}`).join(' ')} onPointerDown={add}>
        <title>Clica para pôr um ponto de volume</title>
      </polyline>
      {keys.map((k, i) => (
        <circle
          key={i}
          cx={k.t * zoom}
          cy={y(k.db)}
          r={4}
          onPointerDown={(e) => drag(e, i, keys)}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            st().setGainKeys(clip.id, keys.filter((_, j) => j !== i));
          }}
        >
          <title>{`${k.db > 0 ? '+' : ''}${k.db} dB · botão direito apaga`}</title>
        </circle>
      ))}
    </svg>
  );
}

/** The switch on the timeline bar: the same project edited like After Effects, DaVinci, Premiere or CapCut. */
export function StyleSwitch() {
  const style = useTl((s) => s.style);
  const pick = (st: TlStyle) => {
    if (st === style) return;
    useTl.getState().setStyle(st);
    const ed = useEditor.getState();
    ed.setTool('select');
    if (st === 'capcut' && !useTl.getState().magnetic && TL.hasGaps(ed.project)) {
      ed.setStatus('CapCut: a faixa principal tem espaços vazios. Liga o magnético (N) para os fechar.');
    } else ed.setStatus(`Timeline ${TL.TL_STYLE_NAMES[st]}: atalhos de ${TL.TL_STYLE_NAMES[st]} (Ctrl+Alt+K mostra-os)`);
  };
  return (
    <div className="seg tl-style" role="radiogroup" aria-label="Estilo da timeline">
      {TL.TL_STYLE_ORDER.map((st) => (
        <button key={st} role="radio" aria-checked={style === st} className={style === st ? 'on' : ''} onClick={() => pick(st)} title={`Editar como no ${TL.TL_STYLE_NAMES[st]}: aspeto, gestos e atalhos`}>
          {TL.TL_STYLE_NAMES[st]}
        </button>
      ))}
    </div>
  );
}

/** V1, V2... from the bottom video track up, A1, A2... for the sounds (Resolve and Premiere names). */
function trackCodes(tracks: Track[]) {
  const out: Record<string, string> = {};
  let v = 0;
  let a = 0;
  for (const t of tracks) out[t.id] = t.kind === 'audio' ? `A${++a}` : `V${++v}`;
  return out;
}
/** CapCut names its rows by what they hold. */
function capcutRow(t: Track, role: string, isMain: boolean): [string, string] {
  if (isMain) return ['', 'Principal'];
  if (role === 'text') return ['text', t.clips.some((c) => c.words?.length) ? 'Legenda' : 'Texto'];
  if (t.kind === 'video') return t.clips.length && t.clips.every((c) => isGen(c)) ? ['fx', 'Efeito'] : ['sticker', 'Camada'];
  if (role === 'music') return ['sound', 'Música'];
  if (role === 'voice') return ['sound', 'Voz'];
  return ['sound', 'SFX'];
}
const HINTS: Record<TlStyle, string> = {
  davinci: 'Espaço reproduz · J K L shuttle · A seleção · T trim · B blade · I / O marcas · F9 insert · F10 overwrite · ↑ ↓ cortes · Ctrl+Z desfaz',
  premiere: 'V seleção · C razor · B ripple · N rolling · Y slip · U slide · Q / W ripple trim · Ctrl+K corta · , insert · . overwrite · ↑ ↓ cortes',
  capcut: 'Ctrl+B divide · Q / W apaga à esquerda / direita · Delete apaga e fecha · N magnético · S íman · Ctrl+D duplica · Shift+Z ver tudo',
  ae: 'P S R T propriedades · U animadas · Alt+P/S/R/T keyframe · F9 easy ease · J K keyframes · Alt+[ ] aparar · Ctrl+] [ ordem · B N work area',
};

/** A small menu at the pointer (right-click): kept inside the window, closed by a click outside, Esc or a resize. */
function FloatMenu({ x, y, label, onClose, children }: { x: number; y: number; label: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setPos({ x: Math.max(8, Math.min(x, innerWidth - r.width - 8)), y: Math.max(8, Math.min(y, innerHeight - r.height - 8)) });
  }, [x, y]);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const shut = () => close.current();
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) shut();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') shut();
    };
    addEventListener('pointerdown', down, true);
    addEventListener('keydown', key, true);
    addEventListener('blur', shut);
    addEventListener('resize', shut);
    return () => {
      removeEventListener('pointerdown', down, true);
      removeEventListener('keydown', key, true);
      removeEventListener('blur', shut);
      removeEventListener('resize', shut);
    };
  }, []);
  return createPortal(
    <div ref={ref} className="tl-menu" role="menu" aria-label={label} style={{ left: pos.x, top: pos.y }} onContextMenu={(e) => e.preventDefault()}>
      {children}
    </div>,
    document.body,
  );
}

/** Right-click menu of a clip: open it on the Fusion or Cor page, cut, unlink, delete. */
function ClipMenu({ menu, onClose }: { menu: { x: number; y: number; clipId: string }; onClose: () => void }) {
  const st = useEditor.getState;
  const f = st().project.tracks.flatMap((t) => t.clips.map((c) => ({ c, t }))).find((x) => x.c.id === menu.clipId);
  if (!f) return null;
  const { c, t } = f;
  const m = st().project.media.find((x) => x.id === c.mediaId);
  const picture = t.kind === 'video' && ((m && m.kind !== 'audio') || hasPicture(c));
  const gradable = picture || (t.kind === 'video' && isGen(c));
  const playhead = st().playhead;
  const under = playhead > c.start + 0.05 && playhead < end(c) - 0.05;
  const run = (fn: () => void) => () => {
    onClose();
    try {
      fn();
    } catch (e) {
      st().setStatus((e as Error).message);
    }
  };
  const open = (page: 'fusion' | 'color') =>
    run(() => {
      st().select(c.id);
      // The page shows the clip under the playhead: bring it onto the clip.
      if (playhead < c.start || playhead >= end(c)) st().seek(c.start);
      st().setPage(page);
    });
  return (
    <FloatMenu x={menu.x} y={menu.y} label="Clip" onClose={onClose}>
      {picture && (
        <button role="menuitem" onClick={open('fusion')}>
          Abrir na página Fusion
        </button>
      )}
      {gradable && (
        <button role="menuitem" onClick={open('color')}>
          Abrir na página Cor
        </button>
      )}
      {(picture || gradable) && <hr />}
      <button role="menuitem" disabled={!under} onClick={run(() => st().splitAt(playhead, c.id))}>
        Cortar na cabeça de leitura
      </button>
      {c.link && (
        <button role="menuitem" onClick={run(() => st().unlinkClip(c.id))}>
          Desligar imagem do som
        </button>
      )}
      <div className="tl-menu-flags" role="group" aria-label="Flag">
        {FLAGS.map((col) => (
          <button key={col} role="menuitemradio" aria-checked={c.flag === col} aria-label={`Flag ${col}`} style={{ background: col }} onClick={run(() => st().setFlag(c.id, c.flag === col ? null : col))} />
        ))}
      </div>
      <hr />
      <button role="menuitem" className="danger" onClick={run(() => st().deleteClip(c.id))}>
        Apagar
      </button>
      <button role="menuitem" className="danger" onClick={run(() => st().deleteClip(c.id, true))}>
        Apagar e fechar o espaço
      </button>
    </FloatMenu>
  );
}

/** Right-click menu of a track header: new tracks, rename, order, delete. */
function TrackMenu({ menu, tracks, onClose, onRename }: { menu: Menu; tracks: Track[]; onClose: () => void; onRename: (id: string) => void }) {
  const st = useEditor.getState;
  const t = tracks.find((x) => x.id === menu.trackId) ?? null;
  const run = (fn: () => void) => () => {
    onClose();
    try {
      fn();
    } catch (e) {
      st().setStatus((e as Error).message);
    }
  };
  const same = t ? tracks.filter((x) => x.kind === t.kind) : [];
  const at = t ? same.indexOf(t) : -1;
  const onlyVideo = t?.kind === 'video' && same.length <= 1;
  const n = t?.clips.length ?? 0;
  return (
    <FloatMenu x={menu.x} y={menu.y} label={t ? `Pista ${t.name}` : 'Pistas'} onClose={onClose}>
      {t && (
        <>
          <button role="menuitem" onClick={run(() => onRename(t.id))}>
            Mudar o nome…
          </button>
          <hr />
        </>
      )}
      <button role="menuitem" onClick={run(() => st().addTrack('video'))}>
        Nova pista de vídeo
      </button>
      <button role="menuitem" onClick={run(() => st().addTrack('audio'))}>
        Nova pista de áudio
      </button>
      {t && (
        <>
          <hr />
          <button role="menuitem" disabled={at <= 0} onClick={run(() => st().moveTrack(t.id, 'up'))}>
            Mover para cima
          </button>
          <button role="menuitem" disabled={at < 0 || at >= same.length - 1} onClick={run(() => st().moveTrack(t.id, 'down'))}>
            Mover para baixo
          </button>
          <hr />
          {t.kind !== 'audio' && (
            <button role="menuitem" onClick={run(() => st().toggleTrack(t.id, 'hidden'))}>
              {t.hidden ? 'Mostrar pista' : 'Esconder pista'}
            </button>
          )}
          {t.kind !== 'audio' && t.clips.some((c) => typeof c.text === 'string' && !c.mediaId) && (
            <button role="menuitem" title="Com uma máscara Pessoa à frente: os textos desta pista ficam por cima da pessoa (os das outras pistas passam atrás)" onClick={run(() => st().toggleTrack(t.id, 'front'))}>
              {t.front ? '✓ Textos à frente da pessoa' : 'Textos à frente da pessoa'}
            </button>
          )}
          {t.kind === 'audio' && (
            <button role="menuitem" onClick={run(() => st().toggleTrack(t.id, 'muted'))}>
              {t.muted ? 'Ligar o som' : 'Silenciar pista'}
            </button>
          )}
          <button role="menuitem" className="danger" disabled={onlyVideo} title={onlyVideo ? 'É a única pista de vídeo' : undefined} onClick={run(() => st().removeTrack(t.id, true))}>
            {n ? `Apagar pista e ${n} ${n === 1 ? 'clip' : 'clips'}` : 'Apagar pista'}
          </button>
        </>
      )}
    </FloatMenu>
  );
}

/** Open timelines as tabs (like Resolve): each keeps its own project, undo and playhead. */
function TimelineTabs() {
  const tabs = useEditor((s) => s.timelines);
  const active = useEditor((s) => s.activeTimeline);
  const liveName = useEditor((s) => s.project.name);
  const liveDirty = useEditor((s) => s.dirty);
  const close = (id: string, name: string, dirty: boolean) => {
    if (dirty && !window.confirm(`"${name}" tem alterações por guardar. Fechar a timeline e perdê-las?`)) return;
    useEditor.getState().closeTimeline(id);
  };
  return (
    <div className="tl-tabs" role="tablist" aria-label="Timelines abertas">
      {tabs.map((t) => {
        const on = t.id === active;
        const name = (on ? liveName : t.project.name) || 'Sem título';
        const dirty = on ? liveDirty : t.dirty;
        return (
          <div key={t.id} className={`tl-tab${on ? ' on' : ''}`} role="tab" aria-selected={on} title={t.filePath ?? name}>
            <button className="tl-tab-name" onClick={() => useEditor.getState().switchTimeline(t.id)}>
              {dirty && <i className="tl-tab-dot" aria-label="Alterações por guardar" />}
              {name}
            </button>
            <button className="tl-tab-x" onClick={() => close(t.id, name, dirty)} title="Fechar timeline" aria-label={`Fechar ${name}`}>
              ×
            </button>
          </div>
        );
      })}
      <button className="tl-tab-add" onClick={() => useEditor.getState().newTimeline()} title="Projeto novo" aria-label="Projeto novo">
        +
      </button>
    </div>
  );
}

export function Timeline({ roomy: wide = false }: { roomy?: boolean } = {}) {
  const project = useEditor((s) => s.project);
  const zoom = useEditor((s) => s.zoom);
  const playhead = useEditor((s) => s.playhead);
  const peers = useCollab((s) => s.peers);
  const session = useCollab((s) => s.session?.id ?? null);
  const peerSel = useMemo(() => {
    const out: Record<string, string> = {};
    for (const p of Object.values(peers)) if (p.presence?.selected && p.presence.session === session) out[p.presence.selected] = peerColor(p.id);
    return out;
  }, [peers, session]);
  const selected = useEditor((s) => s.selected);
  const snap = useEditor((s) => s.snap);
  const status = useEditor((s) => s.status);
  const busy = useEditor((s) => s.busy);
  const progress = useEditor((s) => s.exportProgress);
  const teamWorks = useEditor((s) => s.tabLock !== null);
  const scroll = useRef<HTMLDivElement>(null);
  const heads = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [dropLane, setDropLane] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [WAVE, setWave] = useState(waveColors);
  // Tracks centred like DaVinci: video tracks stack up from the middle, audio tracks down from it.
  const tlStyle = useTl((s) => s.style);
  const [tlBox, setTlBox] = useState({ h: 0, ruler: 30 });
  useEffect(() => {
    const el = scroll.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setTlBox({ h: el.clientHeight, ruler: (el.querySelector('.ruler') as HTMLElement | null)?.offsetHeight ?? 30 }));
    ro.observe(el);
    return () => ro.disconnect();
  });
  const nVideo = project.tracks.filter((t) => t.kind !== 'audio').length;
  useEffect(() => {
    const on = () => setWave(waveColors());
    window.addEventListener('cinemex:tlcolors', on);
    return () => window.removeEventListener('cinemex:tlcolors', on);
  }, []);
  // Heights of the video and audio rows (DaVinci-style blue bar between them), remembered.
  const [rowH, setRowH] = useState<{ v: number; a: number }>(() => {
    try {
      const j = JSON.parse(localStorage.getItem('cinemex.tl.rows') || 'null');
      if (j && Number.isFinite(j.v) && Number.isFinite(j.a)) return j;
    } catch {
      /* private mode */
    }
    return { v: 50, a: 50 };
  });
  const firstAudio = useMemo(() => screenOrder(project.tracks).find((t) => t.kind === 'audio')?.id, [project.tracks]);
  const startRows = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const y0 = e.clientY;
    const r0 = rowH;
    const nV = Math.max(1, project.tracks.filter((t) => t.kind !== 'audio').length);
    const nA = Math.max(1, project.tracks.filter((t) => t.kind === 'audio').length);
    const lim = (v: number) => Math.round(Math.max(26, Math.min(160, v)));
    document.body.classList.add('resizing-row');
    let last = r0;
    const move = (ev: PointerEvent) => {
      const dy = ev.clientY - y0;
      last = { v: lim(r0.v + dy / nV), a: lim(r0.a - dy / nA) };
      setRowH(last);
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      document.body.classList.remove('resizing-row');
      try {
        localStorage.setItem('cinemex.tl.rows', JSON.stringify(last));
      } catch {
        /* private mode */
      }
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
  };
  const resetRows = () => {
    setRowH({ v: 50, a: 50 });
    try {
      localStorage.removeItem('cinemex.tl.rows');
    } catch {
      /* private mode */
    }
  };
  // Estúdio (wide timeline): named tracks with a coloured icon, a tall main video row and slim text
  // rows, starting at the top. Only for the DaVinci style: the others keep their own app's look.
  const roomy = wide && tlStyle === 'davinci';
  const mainId = useMemo(() => (roomy ? project.tracks.find((t) => t.kind === 'video' && t.clips.some((c) => !isText(c) && !isGen(c)))?.id : undefined), [roomy, project.tracks]);
  const laneH = (t: Track) => {
    const base = t.kind === 'audio' ? rowH.a : rowH.v;
    if (!roomy) return base;
    if (t.id === mainId) return Math.round(base * 1.4);
    return Math.max(26, Math.round(base * (t.clips.length ? 0.68 : 0.54)));
  };
  const midPad = roomy ? 0 : Math.max(0, Math.round(tlBox.h / 2 - tlBox.ruler - 24 - nVideo * rowH.v - 4));
  const sep = <div className="tl-vasep" onPointerDown={startRows} onDoubleClick={resetRows} title="Arrasta: mais altura ao vídeo ou ao áudio (duplo clique: repor)" role="separator" aria-orientation="horizontal" />;
  const [clipMenu, setClipMenu] = useState<{ x: number; y: number; clipId: string } | null>(null);
  const linked = useEditor((s) => s.linked);
  const tool = useEditor((s) => s.tool);
  const markIn = useEditor((s) => s.markIn);
  const markOut = useEditor((s) => s.markOut);
  const posLock = useEditor((s) => s.posLock);
  const [zoomMode, setZoomMode] = useState<'full' | 'detail' | 'custom'>('custom');
  const trim = useRef<TrimDrag | null>(null);
  const st = useEditor.getState;
  const page = useEditor((s) => s.page);
  const trimMode = useTl((s) => s.trimMode);
  const extraTool = useTl((s) => s.extraTool);
  const untargeted = useTl((s) => s.untargeted);
  const magnetic = useTl((s) => s.magnetic);
  const codes = useMemo(() => trackCodes(project.tracks), [project.tracks]);
  const main = useMemo(() => (tlStyle === 'capcut' ? TL.mainTrack(project) : null), [tlStyle, project]);
  const fitRef = useRef<() => void>(() => {});
  useEffect(() => {
    const fit = () => fitRef.current();
    addEventListener('cinemex:zoomfit', fit);
    return () => removeEventListener('cinemex:zoomfit', fit);
  }, []);

  const total = projectDuration(project);
  const width = Math.max((total + 20) * zoom, 2000);
  const tracks = useMemo(() => screenOrder(project.tracks), [project.tracks]);
  const media = useMemo(() => new Map(project.media.map((m) => [m.id, m])), [project.media]);

  const timeAt = (clientX: number) => {
    const el = scroll.current!;
    return Math.max(0, (clientX - el.getBoundingClientRect().left + el.scrollLeft) / zoom);
  };

  const snapTime = (t: number, ignore: string) => {
    if (!snap) return t;
    let best = t;
    let bestD = SNAP_PX / zoom;
    const consider = (x: number) => {
      const d = Math.abs(x - t);
      if (d < bestD) {
        bestD = d;
        best = x;
      }
    };
    consider(st().playhead);
    consider(0);
    for (const tr of project.tracks) for (const c of tr.clips) if (c.id !== ignore) (consider(c.start), consider(end(c)));
    for (const mk of project.markers ?? []) consider(mk.t);
    return best;
  };

  // ---------------------------------------------------------------- tick marks
  const step = zoom > 160 ? 0.5 : zoom > 60 ? 1 : zoom > 25 ? 2 : zoom > 12 ? 5 : 10;
  const major = step * 5;
  const ticks = [];
  for (let t = 0; t * zoom < width; t += step) {
    const isMajor = Math.abs(t / major - Math.round(t / major)) < 1e-6;
    ticks.push(
      <div key={t} className={`tick${isMajor ? ' major' : ''}`} style={{ left: t * zoom, top: isMajor ? 0 : 14 }}>
        {isMajor && <span>{rulerTc(t, project.canvas.fps)}</span>}
      </div>,
    );
  }

  // ---------------------------------------------------------------- clip gestures
  const onClipDown = (e: React.PointerEvent, c: Clip, kind: Drag['kind'], trackKind: string, track?: Track) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    const xt = useTl.getState().extraTool;
    if (xt === 'hand') return startPan(e);
    if (xt === 'type') return void st().addText('Texto', snapTime(timeAt(e.clientX), ''), 3, 'title');
    st().select(c.id);
    if (track?.locked) return st().setStatus(`A pista ${track.name} está bloqueada`);
    // Blade: a click cuts the clip there (snapped like everything else).
    if (st().tool === 'blade') {
      st().splitAt(snapTime(timeAt(e.clientX), ''), c.id);
      afterEdit();
      return;
    }
    if (st().tool === 'trim') return startTrim(e, c, kind, track);
    if (kind === 'move' && st().posLock) return;
    st().beginGesture();
    drag.current = { kind, id: c.id, x0: e.clientX, start: c.start, in: c.in, out: c.out, speed: speedOf(c), trackKind };
    // Followed on the window: a clip dragged to another track is drawn again there, in another lane.
    const move = (ev: PointerEvent) => gesture.current.move(ev);
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      gesture.current.up();
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  };
  /** Trim tool, like Resolve: ends = ripple (or roll right on a cut between two clips), middle = slip, Alt + middle = slide. */
  const startTrim = (e: React.PointerEvent, c: Clip, kind: Drag['kind'], track?: Track) => {
    let op: TrimDrag['op'] = kind === 'move' ? (e.altKey ? 'slide' : 'slip') : 'ripple';
    let id = c.id;
    const at = timeAt(e.clientX);
    // In the middle of a clip the nearer end counts (Premiere's ripple and rolling tools).
    const nearLeft = kind === 'left' || (kind === 'move' && at - c.start < end(c) - at);
    let edge: TrimDrag['edge'] = kind === 'left' ? 'left' : 'right';
    const mode = useTl.getState().trimMode;
    if (mode !== 'auto') {
      op = mode;
      edge = nearLeft ? 'left' : 'right';
      if (mode === 'roll') {
        const pair = track ? ED.cutAt(track, nearLeft ? c.start : end(c), 0.02) : null;
        if (!pair) return st().setStatus('Rolling: carrega num corte entre dois clips encostados');
        id = pair[0].id;
      }
    } else if (kind !== 'move' && track) {
      // Right on the cut (4 px) between two touching clips: roll.
      const cutT = kind === 'left' ? c.start : end(c);
      const pair = ED.cutAt(track, cutT, 0.02);
      if (pair && Math.abs(e.clientX - (cutT * zoom - scroll.current!.scrollLeft + scroll.current!.getBoundingClientRect().left)) <= 4) {
        op = 'roll';
        id = pair[0].id;
      }
    }
    st().beginGesture();
    trim.current = { op, id, edge, x0: e.clientX, applied: 0 };
    st().setStatus(op === 'roll' ? 'Roll: mexe só o corte' : op === 'ripple' ? 'Ripple: o resto da pista acompanha' : op === 'slip' ? 'Slip: outra parte do clip, mesmo sítio (Alt = slide)' : 'Slide: o clip desliza entre os vizinhos');
    const move = (ev: PointerEvent) => {
      const d = trim.current;
      if (!d) return;
      const want = (ev.clientX - d.x0) / zoom - d.applied;
      if (Math.abs(want) < 1e-4) return;
      st().live((p) => {
        try {
          if (d.op === 'ripple') {
            const got = ED.rippleTrim(p, d.id, d.edge, want);
            d.applied += d.edge === 'left' ? -got : got;
          } else if (d.op === 'roll') {
            const pr = ED.cutAt(p.tracks.find((t) => t.clips.some((x) => x.id === d.id))!, end(p.tracks.flatMap((t) => t.clips).find((x) => x.id === d.id)!), 0.02);
            if (pr) d.applied += ED.roll(p, pr[0].id, pr[1].id, want);
          } else if (d.op === 'slip') d.applied -= ED.slip(p, d.id, -want);
          else d.applied += ED.slide(p, d.id, want);
        } catch (err) {
          st().setStatus((err as Error).message);
        }
      });
    };
    const up = () => {
      trim.current = null;
      afterEdit();
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  };

  /** Premiere's hand tool: drag the timeline sideways. */
  const startPan = (e: React.PointerEvent) => {
    const el = scroll.current;
    if (!el) return;
    const x0 = e.clientX;
    const s0 = el.scrollLeft;
    const move = (ev: PointerEvent) => (el.scrollLeft = s0 - (ev.clientX - x0));
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };

  const zoomTo = (mode: 'full' | 'detail' | 'custom') => {
    setZoomMode(mode);
    const el = scroll.current;
    if (!el) return;
    if (mode === 'full') st().setZoom((el.clientWidth - 40) / Math.max(1, total));
    else if (mode === 'detail') {
      st().setZoom(240);
      requestAnimationFrame(() => el && (el.scrollLeft = Math.max(0, st().playhead * 240 - el.clientWidth / 2)));
    }
  };

  fitRef.current = () => zoomTo('full');

  const onClipMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dt = (e.clientX - d.x0) / zoom;
    const len = (d.out - d.in) / d.speed;
    const isMedia = d.trackKind !== 'text';
    // The lane under the pointer: a clip can go to any other track of its kind.
    const lane = d.kind === 'move' ? (document.elementsFromPoint(e.clientX, e.clientY).find((el) => el instanceof HTMLElement && el.dataset.lane) as HTMLElement | undefined) : undefined;
    const toId = lane?.dataset.lane;
    st().live((p) => {
      if (toId) {
        const from = p.tracks.find((tr) => tr.clips.some((c) => c.id === d.id));
        const to = p.tracks.find((tr) => tr.id === toId);
        if (from && to && from !== to && to.kind === from.kind) {
          const i = from.clips.findIndex((c) => c.id === d.id);
          to.clips.push(...from.clips.splice(i, 1));
        }
      }
      for (const tr of p.tracks)
        for (const c of tr.clips) {
          if (c.id !== d.id) continue;
          const m = c.mediaId ? p.media.find((x) => x.id === c.mediaId) : null;
          const max = m && m.kind !== 'image' ? m.duration : 3600;
          if (d.kind === 'move') {
            let s = Math.max(0, d.start + dt);
            const snappedStart = snapTime(s, d.id);
            const snappedEnd = snapTime(s + len, d.id) - len;
            s = Math.abs(snappedStart - s) <= Math.abs(snappedEnd - s) ? snappedStart : snappedEnd;
            c.start = r3(Math.max(0, s));
          } else if (d.kind === 'left') {
            let ns = snapTime(Math.max(0, d.start + dt), d.id);
            let nin = d.in + (ns - d.start) * d.speed;
            if (isMedia && nin < 0) {
              ns -= nin / d.speed;
              nin = 0;
            }
            if (nin > d.out - 0.1) {
              ns -= (nin - (d.out - 0.1)) / d.speed;
              nin = d.out - 0.1;
            }
            c.start = r3(ns);
            if (isMedia) c.in = r3(nin);
            else c.out = r3(d.out - (ns - d.start));
          } else {
            const nend = snapTime(d.start + len + dt, d.id);
            c.out = r3(Math.max(c.in + 0.1, Math.min(max, d.in + (nend - d.start) * d.speed)));
          }
        }
    });
  };
  const onClipUp = () => {
    if (!drag.current) return;
    drag.current = null;
    st().live((p) => p.tracks.forEach((t) => t.clips.sort((a, b) => a.start - b.start)));
    afterEdit();
  };
  // The window listeners of a drag always call the handlers of the latest render (zoom, snapping).
  const gesture = useRef({ move: onClipMove, up: onClipUp });
  gesture.current = { move: onClipMove, up: onClipUp };

  // ---------------------------------------------------------------- scrubbing
  const scrub = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    st().seek(timeAt(e.clientX));
    const move = (ev: PointerEvent) => st().seek(timeAt(ev.clientX));
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };

  const onDrop = (e: React.DragEvent, track: Track) => {
    e.preventDefault();
    setDropLane(null);
    // A generator from the Efeitos tab lands on the track it is dropped on (any video track).
    const gen = e.dataTransfer.getData('application/x-ec-gen') as GenKind | '';
    if (gen && GENERATORS[gen]) {
      st().addGenerator(gen, { start: snapTime(timeAt(e.clientX), ''), trackId: track.kind === 'video' ? track.id : undefined });
      return;
    }
    // A sound or a track from the Efeitos / Música libraries: imported on first use, on an audio track.
    const at = snapTime(timeAt(e.clientX), '');
    const sfx = e.dataTransfer.getData(SFX_DRAG);
    if (sfx) {
      void addSfx(sfx, at, 0.8, track.kind === 'audio' ? track.id : undefined).catch((err: Error) => st().setStatus(err.message));
      return;
    }
    const song = e.dataTransfer.getData(MUSIC_DRAG);
    if (song) {
      void addMusicFile(song, at, track.kind === 'audio' ? track.id : undefined).catch((err: Error) => st().setStatus(err.message));
      return;
    }
    const id = e.dataTransfer.getData('application/x-ec-media');
    const m = id && media.get(id);
    if (!m) return;
    const want = m.kind === 'audio' ? 'audio' : 'video';
    st().addClip(m.id, { start: snapTime(timeAt(e.clientX), ''), trackId: track.kind === want ? track.id : undefined });
  };

  const sel = selected;
  // The other half of the selected clip (its sound, or its picture) is marked too.
  const selLink = useMemo(() => (sel ? project.tracks.flatMap((t) => t.clips).find((c) => c.id === sel)?.link : undefined), [project.tracks, sel]);
  const openMenu = (e: React.MouseEvent, trackId: string | null) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({ x: e.clientX, y: e.clientY, trackId });
  };
  const videoTracks = tracks.filter((x) => x.kind === 'video').length;
  return (
    <section className={`timeline tool-${tool} tls-${tlStyle}${roomy ? ' roomy' : ''}${extraTool ? ` xtool-${extraTool}` : ''}`} aria-label="Timeline">
      <TimelineTabs />
      <div className="tl-tools">
        <StyleSwitch />
        <i className="tl-sep" />
        {tlStyle === 'capcut' && <CapcutTools />}
        {tlStyle === 'ae' && <AeTools />}
        {(tlStyle === 'davinci' || tlStyle === 'premiere') && (
          <>
        {tlStyle === 'davinci' && (
          <>
        <div className="tl-group" role="radiogroup" aria-label="Ferramenta">
          {(
            [
              ['select', 'cursor', 'Seleção: mexer e aparar clips (A)'],
              ['trim', 'trimTool', 'Trim: pontas = ripple, no corte = roll, meio = slip, Alt + meio = slide (T)'],
              ['blade', 'blade', 'Blade: clica num clip para o cortar (B)'],
            ] as const
          ).map(([t, icon, label]) => (
            <button key={t} role="radio" aria-checked={tool === t} className={`btn icon round${tool === t ? ' on' : ''}`} onClick={() => st().setTool(t)} title={label} aria-label={label}>
              <Icon name={icon} />
              {roomy && <span className="tl-lab">{t === 'select' ? 'Selecionar' : t === 'trim' ? 'Aparar' : 'Lâmina'}</span>}
            </button>
          ))}
        </div>
        <i className="tl-sep" />
          </>
        )}
        <div className="tl-group" role="group" aria-label="Editar a partir da Média">
          {EDITS.map(([mode, icon, label]) => (
            <button
              key={mode}
              className="btn icon round"
              onClick={() => {
                try {
                  st().editToTimeline(mode);
                } catch (err) {
                  st().setStatus((err as Error).message);
                }
              }}
              title={`${label}. Fonte: o ficheiro escolhido na Média${mode !== 'replace' ? '; com In e Out marcados usa esse troço' : ''}`}
              aria-label={label}
            >
              <Icon name={icon} />
            </button>
          ))}
        </div>
        <i className="tl-sep" />
        <div className="tl-group" role="group" aria-label="Ajudas">
          <button className={`btn icon round${snap ? ' on' : ''}`} onClick={() => st().setSnap(!snap)} title="Íman: colar às pontas dos clips (N)" aria-pressed={snap} aria-label="Íman">
            <Icon name="magnet" />
            {roomy && <span className="tl-lab">Íman</span>}
          </button>
          <button className={`btn icon round${linked ? ' on' : ''}`} onClick={() => st().setLinked(!linked)} title={linked ? 'Imagem e som ligados: movem-se, cortam-se e apagam-se juntos (clica para mexer em cada um à parte)' : 'Imagem e som soltos: cada um mexe-se à parte (clica para voltar a ligar)'} aria-pressed={linked} aria-label="Ligar imagem e som">
            <Icon name="link" />
          </button>
          <button className={`btn icon round${posLock ? ' on' : ''}`} onClick={() => st().setPosLock(!posLock)} title="Bloquear posição: os clips não saem do sítio (aparar e cortar continua)" aria-pressed={posLock} aria-label="Bloquear posição">
            <Icon name="posLock" />
          </button>
        </div>
        <i className="tl-sep" />
        <div className="tl-group" role="group" aria-label="Marcas">
          <button className="btn icon round" disabled={!sel} onClick={() => sel && st().setFlag(sel, project.tracks.flatMap((t) => t.clips).find((c) => c.id === sel)?.flag ? null : FLAGS[0]!)} title="Flag no clip escolhido (G); mais cores no botão direito" aria-label="Flag">
            <Icon name="flag" />
          </button>
          <button className="btn icon round" onClick={() => st().addMarker(st().playhead)} title="Marcador na cabeça de leitura (M)" aria-label="Marcador">
            <Icon name="marker" />
          </button>
        </div>
        <i className="tl-sep" />
        <button className="btn icon round" onClick={() => st().addText('Texto', st().playhead, 3, 'title')} title="Acrescentar texto (Ctrl+T)" aria-label="Acrescentar texto">
          <Icon name="text" />
        </button>
        <div className="tl-add" role="group" aria-label="Nova pista">
          <button className="btn icon round" onClick={() => setAddOpen((o) => !o)} title="Nova pista" aria-label="Nova pista" aria-expanded={addOpen}>
            <Icon name="plus" />
          </button>
          {addOpen && (
            <div className="tl-add-menu" role="menu">
              {(
                [
                  ['video', 'Pista de vídeo'],
                  ['audio', 'Pista de áudio'],
                ] as const
              ).map(([k, l]) => (
                <button
                  key={k}
                  role="menuitem"
                  onClick={() => {
                    st().addTrack(k);
                    setAddOpen(false);
                  }}
                >
                  {l}
                </button>
              ))}
            </div>
          )}
        </div>
          </>
        )}
        <div className="spacer" />
        <div className="tl-zoom" role="group" aria-label="Zoom da timeline">
          <button className="btn ghost icon" onClick={() => st().setZoom(zoom / 1.4)} title="Afastar (-)" aria-label="Afastar">
            <Icon name="zoomOut" />
          </button>
          <input className="range" type="range" min={8} max={600} value={zoom} onChange={(e) => (setZoomMode('custom'), st().setZoom(Number(e.target.value)))} aria-label="Zoom" />
          <button className="btn ghost icon" onClick={() => st().setZoom(zoom * 1.4)} title="Aproximar (+)" aria-label="Aproximar">
            <Icon name="zoomIn" />
          </button>
        </div>
        <div className="seg tl-zmodes" role="radiogroup" aria-label="Modo de zoom">
          {(
            [
              ['full', 'Extensão', 'Ver a timeline toda'],
              ['detail', 'Detalhe', 'Perto da cabeça de leitura'],
              ['custom', 'Personalizado', 'O zoom que escolheres'],
            ] as const
          ).map(([m, l, h]) => (
            <button key={m} role="radio" aria-checked={zoomMode === m} className={zoomMode === m ? 'on' : ''} onClick={() => zoomTo(m)} title={h}>
              {l}
            </button>
          ))}
        </div>
      </div>

      {tlStyle === 'ae' ? (
        <AeTimeline />
      ) : (
      <div className={`tl-body st-${tlStyle}`} style={{ ['--vh' as string]: `${rowH.v}px`, ['--ah' as string]: `${rowH.a}px` }}>
        {tlStyle === 'premiere' && <PremiereTools />}
        <div className="tl-heads" ref={heads} onContextMenu={(e) => openMenu(e, null)}>
          <div style={{ height: midPad }} aria-hidden="true" />
          <div className="tl-addrow">
            <button className="tl-addtrack" onClick={() => st().addTrack('video')} title="Nova pista de vídeo por cima">
              + Vídeo
            </button>
          </div>
          {tracks.map((t) => {
            const role = roleOf(t, tracks);
            const isMain = main?.id === t.id;
            const [ccIcon, ccName] = capcutRow(t, role, isMain);
            const cover = isMain ? media.get(t.clips[0]?.mediaId ?? '')?.thumb : undefined;
            return (
            <div key={t.id} className={`tl-head r-${role}${menu?.trackId === t.id ? ' menu-open' : ''}${isMain ? ' main' : ''}${t.id === firstAudio ? ' first-audio' : ''}`} style={roomy ? { height: laneH(t) } : undefined} onContextMenu={(e) => openMenu(e, t.id)} title="Botão direito: opções da pista">
              {t.id === firstAudio && sep}
              {tlStyle === 'premiere' && (
                <>
                  <span className={`pr-patch${(t.kind === 'video' ? codes[t.id] === 'V1' : codes[t.id] === 'A1') ? ' on' : ''}`} title="Source patching: onde entra o ficheiro escolhido na Média">
                    {(t.kind === 'video' ? codes[t.id] === 'V1' : codes[t.id] === 'A1') ? codes[t.id] : ''}
                  </span>
                  <button className={`pr-target${untargeted[t.id] ? '' : ' on'}`} onClick={() => useTl.getState().toggleTarget(t.id)} title={untargeted[t.id] ? 'Pista fora do alvo: Ctrl+K não lhe mexe' : 'Pista no alvo: Ctrl+K corta-a'} aria-pressed={!untargeted[t.id]}>
                    {codes[t.id]}
                  </button>
                </>
              )}
              {roomy && <span className="tk-ico"><Icon name={ROLE_ICON[role] ?? 'sound'} /></span>}
              {tlStyle === 'davinci' && !(roomy && codes[t.id] === t.name) && <b className={`tcode${codes[t.id] === 'V1' || codes[t.id] === 'A1' ? ' on' : ''}`} title={t.name}>{codes[t.id]}</b>}
              {tlStyle === 'capcut' && (isMain ? <span className="cc-cover" style={cover ? { backgroundImage: `url(${cover})` } : undefined} title="Capa">Capa</span> : <Icon name={ccIcon} className="icon cc-ico" />)}
              <span className="tname" onDoubleClick={() => setRenaming(t.id)}>
                <i />
                {renaming === t.id ? (
                  <input
                    className="tl-rename"
                    autoFocus
                    defaultValue={t.name}
                    maxLength={40}
                    aria-label="Nome da pista"
                    onFocus={(e) => e.currentTarget.select()}
                    onPointerDown={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                      else if (e.key === 'Escape') {
                        e.currentTarget.value = t.name;
                        e.currentTarget.blur();
                      }
                    }}
                    onBlur={(e) => {
                      const v = e.currentTarget.value.trim();
                      setRenaming(null);
                      if (v && v !== t.name) st().renameTrack(t.id, v);
                    }}
                  />
                ) : (
                  <span className="tlabel" title={t.name}>{tlStyle === 'capcut' ? ccName : t.name}</span>
                )}
              </span>
              <button className={`h-lock${t.locked ? ' locked' : ''}`} onClick={() => st().toggleTrack(t.id, 'locked')} title={t.locked ? 'Desbloquear pista' : 'Bloquear pista: nenhuma edição lhe mexe'} aria-label="Bloquear pista" aria-pressed={Boolean(t.locked)}>
                <Icon name={t.locked ? 'lock' : 'unlock'} />
              </button>
              {t.kind !== 'audio' && (
                <button className={`h-eye${t.hidden ? ' off' : ''}`} onClick={() => st().toggleTrack(t.id, 'hidden')} title={t.hidden ? 'Mostrar pista' : 'Esconder pista'} aria-label="Ver pista">
                  <Icon name={t.hidden ? 'eyeOff' : 'eye'} />
                </button>
              )}
              {t.kind === 'audio' && (
                <button className={`h-eye${t.muted ? ' off' : ''}`} onClick={() => st().toggleTrack(t.id, 'muted')} title={t.muted ? 'Ligar som' : 'Silenciar pista'} aria-label="Som da pista">
                  <Icon name={t.muted ? 'mute' : 'sound'} />
                </button>
              )}
              {!t.clips.length && (t.kind !== 'video' || videoTracks > 1) && (
                <button onClick={() => st().removeTrack(t.id)} title="Apagar pista vazia" aria-label="Apagar pista">
                  <Icon name="close" />
                </button>
              )}
            </div>
            );
          })}
          <div className="tl-addrow">
            <button className="tl-addtrack" onClick={() => st().addTrack('audio')} title="Nova pista de áudio por baixo">
              + Áudio
            </button>
          </div>
        </div>
        {menu && <TrackMenu menu={menu} tracks={tracks} onClose={() => setMenu(null)} onRename={setRenaming} />}
        {clipMenu && <ClipMenu menu={clipMenu} onClose={() => setClipMenu(null)} />}

        <div className="tl-scroll" ref={scroll} onScroll={(e) => heads.current && (heads.current.scrollTop = e.currentTarget.scrollTop)} onWheel={(e) => (e.ctrlKey ? (e.preventDefault(), st().setZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15))) : undefined)}>
          <div className="tl-inner" style={{ width }}>
            <div className="ruler" onPointerDown={scrub}>
              {ticks}
              {(markIn !== null || markOut !== null) && (
                <div className="tl-range" style={{ left: (markIn ?? 0) * zoom, width: Math.max(0, ((markOut ?? total) - (markIn ?? 0)) * zoom) }} title="In / Out (Alt+X limpa)">
                  {markIn !== null && <span className="in">In {fmtTime(markIn, project.canvas.fps)}</span>}
                  {markOut !== null && <span className="out">Out {fmtTime(markOut, project.canvas.fps)}</span>}
                </div>
              )}
              {(project.markers ?? []).map((mk) => (
                <div
                  key={mk.id}
                  className={`tl-marker${mk.beat ? ' beat' : ''}`}
                  style={{ left: mk.t * zoom, ...(mk.color ? { color: mk.color } : {}) }}
                  title={mk.beat ? `Batida ${mk.t.toFixed(2)} s` : `${mk.label ?? 'Marcador'} · ${mk.t.toFixed(2)} s · duplo clique apaga`}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (!mk.beat) st().removeMarker(mk.id);
                  }}
                />
              ))}
            </div>
            <div style={{ height: midPad }} aria-hidden="true" />
            <div className="tl-addrow" />
            {tracks.map((t) => (
              <div
                key={t.id}
                className={`lane r-${roleOf(t, tracks)}${dropLane === t.id ? ' drop' : ''}${t.locked ? ' locked' : ''}${main?.id === t.id ? ' main' : ''}${t.id === firstAudio ? ' first-audio' : ''}`}
                style={roomy ? { height: laneH(t) } : undefined}
                data-lane={t.id}
                onPointerDown={(e) => {
                  if (e.target === e.currentTarget && e.button === 0 && extraTool === 'hand') return startPan(e);
                  if (e.target === e.currentTarget && e.button === 0 && extraTool === 'type') return void st().addText('Texto', snapTime(timeAt(e.clientX), ''), 3, 'title');
                  if (e.target === e.currentTarget) {
                    st().select(null);
                    scrub(e);
                  }
                }}
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes('application/x-ec-media') || e.dataTransfer.types.includes(SFX_DRAG) || e.dataTransfer.types.includes(MUSIC_DRAG) || (e.dataTransfer.types.includes('application/x-ec-gen') && t.kind === 'video')) {
                    e.preventDefault();
                    setDropLane(t.id);
                  }
                }}
                onDragLeave={() => setDropLane(null)}
                onDrop={(e) => onDrop(e, t)}
              >
                {t.id === firstAudio && sep}
                {t.clips.map((c) => {
                  const m = c.mediaId ? media.get(c.mediaId) : undefined;
                  const w = Math.max(6, dur(c) * zoom);
                  // A text is a clip like any other on a video track; it keeps its own colour.
                  const gen = isGen(c) ? c.gen! : null;
                  const kind = isText(c) ? 'text' : gen ? 'gen' : t.kind;
                  // Texts and generators have no source: their ends are dragged freely.
                  const grip = kind === 'text' || kind === 'gen' ? 'text' : t.kind;
                  return (
                    <div
                      key={c.id}
                      data-clip={c.id}
                      className={`clip ${kind}${kind === 'text' ? ' r-text' : ''}${gen ? ` gk-${gen}` : ''}${sel === c.id ? ' sel' : ''}${selLink && c.link === selLink && sel !== c.id ? ' link-sel' : ''}${peerSel[c.id] ? ' peer-sel' : ''}`}
                      style={{ left: c.start * zoom, width: w, opacity: t.hidden || (t.kind === 'audio' && t.muted) ? 0.4 : 1, ...(peerSel[c.id] ? { ['--pc' as string]: peerSel[c.id] } : {}) }}
                      onPointerDown={(e) => onClipDown(e, c, 'move', grip, t)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        st().select(c.id);
                        setClipMenu({ x: e.clientX, y: e.clientY, clipId: c.id });
                      }}
                      onDoubleClick={() => st().seek(c.start)}
                      title={c.text ?? m?.name ?? (gen ? GENERATORS[gen].hint : undefined)}
                    >
                      {m?.thumb && kind === 'video' && <Tiles thumb={m.thumb} orient={c.orient} h={tlStyle === 'capcut' && main?.id === t.id ? 62 : Math.max(16, laneH(t) - 10)} w={w} />}
                      {m?.peaks && kind !== 'text' && !(kind === 'video' && c.silent) && (
                        <div className={`wavebox ${t.kind}`}>
                          <Wave peaks={m.peaks} clip={c} width={w} height={t.kind === 'audio' ? Math.max(16, laneH(t) - 10) : 18} color={t.kind !== 'audio' ? 'rgba(255,255,255,0.55)' : (WAVE[roleOf(t, tracks)] ?? WAVE.music!)} />
                        </div>
                      )}
                      {t.kind === 'audio' && !m?.peaks && <div className="wave" />}
                      {main?.id === t.id && c !== t.clips[0] && <i className="cc-join" aria-hidden="true" />}
                      {page === 'sound' && t.kind === 'audio' && <GainLine clip={c} w={w} h={Math.max(16, rowH.a - 10)} zoom={zoom} />}
                      {c.transitionIn && <div className={`trans in ${c.transitionIn.type}`} style={{ width: Math.min(w, c.transitionIn.d * zoom) }} title={`Entrada: ${c.transitionIn.type} ${c.transitionIn.d}s`} />}
                      {c.transitionOut && <div className={`trans out ${c.transitionOut.type}`} style={{ width: Math.min(w, c.transitionOut.d * zoom) }} title={`Saída: ${c.transitionOut.type} ${c.transitionOut.d}s`} />}
                      {(c.keyframes || c.fusion) &&
                        // Keyframes of the clip and of its Fusion nodes.
                        [...new Set([...Object.values(c.keyframes ?? {}), ...(c.fusion?.nodes ?? []).flatMap((fn) => Object.values(fn.k ?? {}))].flatMap((l) => (l ?? []).map((k) => k.t)))].map((kt) => (
                          <i key={kt} className="kf" style={{ left: kt * zoom }} title={`Keyframe ${kt.toFixed(2)} s`} />
                        ))}
                      <span className="label">
                        {roomy && kind === 'text' && <Icon name="text" className="icon clip-ico" />}
                        {roomy && kind === 'gen' && <Icon name="spark" className="icon clip-ico" />}
                        {c.flag && <i className="flag-dot" style={{ background: c.flag }} aria-label="Flag" />}
                        {(c.speed ?? 1) !== 1 && <b className="spd">{c.speed}×</b>}
                        {gen === 'solid' && <i className="gen-chip" style={{ background: c.genColor ?? '#000' }} />}
                        {c.text ?? m?.name ?? (gen ? GENERATORS[gen].label : 'clip')}
                      </span>
                      <div className="h l" onPointerDown={(e) => onClipDown(e, c, 'left', grip, t)} />
                      <div className="h r" onPointerDown={(e) => onClipDown(e, c, 'right', grip, t)} />
                    </div>
                  );
                })}
              </div>
            ))}
            <div className="tl-addrow" />
            {Object.values(peers).map((p) =>
              p.presence && p.presence.session && p.presence.session === session ? (
                <div key={p.id} className="peer-head" style={{ left: p.presence.playhead * zoom, ['--pc' as string]: peerColor(p.id) }}>
                  <span>{p.hello?.name ?? ''}</span>
                </div>
              ) : null,
            )}
            {markIn !== null && <div className="tl-mark in" style={{ left: markIn * zoom }} />}
            {markOut !== null && <div className="tl-mark out" style={{ left: markOut * zoom }} />}
            <div className="playhead" style={{ left: playhead * zoom, ['--px' as string]: `${Math.round(playhead * zoom)}px` }}>
              <span>{fmtTime(playhead, project.canvas.fps)}</span>
            </div>
          </div>
        </div>
      </div>
      )}

      <div className="status">
        {busy && <span className="busy" aria-hidden="true" />}
        <span className="msg">{status ?? HINTS[tlStyle]}</span>
        {tlStyle === 'capcut' && <span className={`cc-mag${magnetic ? ' on' : ''}`}>{magnetic ? 'Magnético' : 'Magnético desligado'}</span>}
        {tlStyle === 'premiere' && trimMode !== 'auto' && <span className="cc-mag on">{trimMode}</span>}
        <div className="spacer" />
        {progress !== null && (
          <>
            <span>{teamWorks ? 'Rascunho para rever' : 'Exportar'} {Math.round(progress * 100)}%</span>
            <span className="progress">
              <i style={{ width: `${progress * 100}%` }} />
            </span>
            <button className="btn sm ghost" onClick={() => void window.ec.cancelExport()}>
              Cancelar
            </button>
          </>
        )}
      </div>
    </section>
  );
}

/** Premiere's tool column (left of the track headers). */
function PremiereTools() {
  const tool = useEditor((s) => s.tool);
  const trimMode = useTl((s) => s.trimMode);
  const extra = useTl((s) => s.extraTool);
  const on = (id: string) => {
    if (extra) return id === extra;
    if (tool === 'blade') return id === 'razor';
    if (tool === 'trim') return id === trimMode;
    return id === 'select';
  };
  const pick = (id: string) => {
    const ed = useEditor.getState();
    const t = useTl.getState();
    if (id === 'hand' || id === 'type') return (ed.setTool('select'), t.setExtraTool(id));
    t.setExtraTool(null);
    if (id === 'select') return (ed.setTool('select'), t.setTrimMode('auto'));
    if (id === 'razor') return ed.setTool('blade');
    ed.setTool('trim');
    t.setTrimMode(id as 'ripple' | 'roll' | 'slip' | 'slide');
  };
  const TOOLS: [string, string, string][] = [
    ['select', 'cursor', 'Seleção (V)'],
    ['ripple', 'ripple', 'Ripple Edit (B): aparar e o resto acompanha'],
    ['roll', 'roll', 'Rolling Edit (N): mexe só o corte'],
    ['razor', 'blade', 'Razor (C): clica para cortar'],
    ['slip', 'slip', 'Slip (Y): outra parte do clip, mesmo sítio'],
    ['slide', 'slide', 'Slide (U): o clip desliza entre os vizinhos'],
    ['hand', 'hand', 'Mão (H): arrastar a timeline'],
    ['type', 'text', 'Texto (T): clica na timeline para pôr um texto'],
  ];
  return (
    <div className="pr-tools" role="radiogroup" aria-label="Ferramentas">
      {TOOLS.map(([id, icon, label]) => (
        <button key={id} role="radio" aria-checked={on(id)} className={`btn icon${on(id) ? ' on' : ''}`} onClick={() => pick(id)} title={label} aria-label={label}>
          <Icon name={icon} />
        </button>
      ))}
    </div>
  );
}

/** CapCut's row of big plain actions over the timeline. */
function CapcutTools() {
  const sel = useEditor((s) => s.selected);
  const snap = useEditor((s) => s.snap);
  const tool = useEditor((s) => s.tool);
  const magnetic = useTl((s) => s.magnetic);
  const st = useEditor.getState;
  const run = (fn: () => unknown) => () => {
    try {
      fn();
      afterEdit();
    } catch (e) {
      st().setStatus((e as Error).message);
    }
  };
  const target = () => {
    const s = st();
    if (s.selected) return s.selected;
    const m = TL.mainTrack(s.project);
    return m?.clips.find((c) => s.playhead >= c.start && s.playhead < end(c))?.id ?? null;
  };
  const B = ({ icon, label, onClick, disabled, on, iconOnly }: { icon: string; label: string; onClick: () => void; disabled?: boolean; on?: boolean; iconOnly?: boolean }) => (
    <button className={`btn cc-btn${on ? ' on' : ''}${iconOnly ? ' only' : ''}`} onClick={onClick} disabled={disabled} title={label} aria-label={label}>
      <Icon name={icon} />
      {!iconOnly && <span>{label.split(' (')[0]}</span>}
    </button>
  );
  return (
    <div className="tl-group cc-tools" role="group" aria-label="Ferramentas CapCut">
      <B icon="cursor" label="Selecionar (A)" iconOnly on={tool !== 'blade'} onClick={() => st().setTool('select')} />
      <B icon="blade" label="Modo dividir (B)" iconOnly on={tool === 'blade'} onClick={() => st().setTool(tool === 'blade' ? 'select' : 'blade')} />
      <i className="tl-sep" />
      <B icon="split" label="Dividir (Ctrl+B)" onClick={run(() => { const id = target(); if (id) st().splitAt(st().playhead, id); })} />
      <B icon="delLeft" label="Apagar à esquerda (Q)" iconOnly onClick={run(() => { const id = target(); if (id) st().trimSide(id, 'left', st().playhead); })} />
      <B icon="delRight" label="Apagar à direita (W)" iconOnly onClick={run(() => { const id = target(); if (id) st().trimSide(id, 'right', st().playhead); })} />
      <B icon="trash" label="Apagar (Delete)" disabled={!sel} onClick={run(() => sel && st().deleteClip(sel))} />
      <B icon="freeze" label="Congelar" onClick={() => void freezeFrame().then(() => afterEdit()).catch((e) => st().setStatus((e as Error).message))} />
      <B icon="copy" label="Duplicar (Ctrl+D)" disabled={!sel} onClick={run(() => sel && st().duplicateLayer(sel))} />
      <B icon="text" label="Texto" onClick={() => void st().addText('Texto', st().playhead, 3, 'title')} />
      <i className="tl-sep" />
      <B icon="link" label="Magnético (N)" on={magnetic} onClick={() => { useTl.getState().setMagnetic(!magnetic); if (!magnetic) afterEdit(); }} />
      <B icon="magnet" label="Íman (S)" on={snap} onClick={() => st().setSnap(!snap)} />
    </div>
  );
}

/** After Effects bar: property filter, graph editor, new text layer. */
function AeTools() {
  const show = useTl((s) => s.aeShow);
  const graph = useTl((s) => s.graph);
  const t = useTl.getState;
  const SHOW: [typeof show, string, string][] = [
    ['all', 'Tudo', 'Todas as propriedades'],
    ['keyed', 'U', 'Só as que têm keyframes (U)'],
    ['position', 'P', 'Posição (P)'],
    ['scale', 'S', 'Escala (S)'],
    ['rotation', 'R', 'Rotação (R)'],
    ['opacity', 'T', 'Opacidade (T)'],
  ];
  return (
    <>
      <div className="seg ae-show" role="radiogroup" aria-label="Propriedades">
        {SHOW.map(([k, l, h]) => (
          <button key={k} role="radio" aria-checked={show === k} className={show === k ? 'on' : ''} onClick={() => t().setAeShow(k)} title={h}>
            {l}
          </button>
        ))}
      </div>
      <button className={`btn icon round${graph ? ' on' : ''}`} onClick={() => t().setGraph(!graph)} title="Editor de gráficos (Shift+F3)" aria-pressed={graph} aria-label="Editor de gráficos">
        <Icon name="graph" />
      </button>
      <button className="btn icon round" onClick={() => void useEditor.getState().addText('Texto', useEditor.getState().playhead, 3, 'title')} title="Nova layer de texto (Ctrl+Alt+Shift+T)" aria-label="Nova layer de texto">
        <Icon name="text" />
      </button>
    </>
  );
}
