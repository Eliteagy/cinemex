// Motion page (docs/design/motion-PLAN.md, mock motion-mock.png): motion design with Remotion.
// Left: library of templates / "Gerar com IA". Centre: the live motion (Remotion Player) over the
// project's frame ("Sobre o vídeo") or on its own background ("Cena"); drag it to place it.
// Right: properties from the template's fields. Bottom: the motion's timing and the Motion track.
// "Aplicar ao reel" renders the motion (electron/motion.cjs, cached) and puts the file on the timeline.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Player, Thumbnail } from '@remotion/player';
import { FrameCtl, MotionFrame, type Box as GBox } from './MotionFrame';
import { checkMotionCode } from '../../motion/custom';
import { useEditor } from '../store';
import { DEFAULT_QUAD, applyMotion, cleanSpec, glueMotion, motionBehindPerson, motionEngine, pinMotion, renderMotion, ringAroundPerson, unglueMotion, unpinMotion } from '../motionActions';
import { fmtTime } from '../lib/project';
import { motionHide } from '../engine/player';
import { Viewer } from './Viewer';
import { Box } from './Pages';
import { Icon } from './Icon';
import { MotionView } from '../../motion/view';
import { loadMotionFonts } from '../../motion/fonts';

void loadMotionFonts();
import { COMMON, TEMPLATES, templateById, type Field, type MotionCategory, type MotionTemplate } from '../../motion/templates';
import type { BrandKit, MotionGenResult, MotionSpec } from '../types';
import { BrandBar } from './BrandBar';
import { HerkCards } from './HerkCards';

const st = useEditor.getState;
/** Size of each template in the 16:9 library tiles (graphics scale from the shorter side). */
const THUMB_SCALE: Record<string, number> = { orbita: 1.1, capitulos: 1.2, perfil: 1.3, holograma: 1.2, checklist: 1.4, terminal: 1.3, notificacao: 1.3, noticia: 1, colagem: 1, fita: 1, anel3d: 0.9, grafico: 1.1, fundo: 1, neon: 1.1, retro: 1.0, titulo: 1.25, lower: 1.5, lista: 1.4, icones: 1.35, logo: 1.2, mapa: 1.15, seta: 1.6, cta: 1.6, progresso: 1, transicao: 1, contador: 1.6, cartao: 1.6 };
const CATS: ('Todos' | MotionCategory)[] = ['Todos', 'IA', 'Néon e retro', 'Gráficos', 'Fundos', 'Colagem', 'Interface', 'Títulos', 'Lower thirds', 'Números', 'Imobiliário', 'Ícones', 'Setas', 'CTA', 'Transições'];
type Mode = 'video' | 'cena';

/** The motion being edited: a template, its props, length, and the timeline clip it came from (if any). */
interface Draft extends MotionSpec {
  clipId: string | null;
}
/** A new motion from a template, in the colours and font of the project's brand kit (if any). */
const brandProps = (b?: BrandKit | null): Record<string, unknown> => (b ? { color: b.primary, textColor: b.text, font: b.font } : {});
const fresh = (t: MotionTemplate, b?: BrandKit | null): Draft => ({ tpl: t.id, props: { ...t.defaults, ...brandProps(b) }, dur: t.dur, clipId: null });

function useLocal<T>(key: string, first: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const s = localStorage.getItem(`cinemex.motion.${key}`);
      return s ? (JSON.parse(s) as T) : first;
    } catch {
      return first;
    }
  });
  return [
    v,
    (n: T) => {
      setV(n);
      try {
        localStorage.setItem(`cinemex.motion.${key}`, JSON.stringify(n));
      } catch {
        /* private mode */
      }
    },
  ];
}

export function MotionPage() {
  const canvas = useEditor((s) => s.project.canvas);
  const selected = useEditor((s) => s.selected);
  const tracks = useEditor((s) => s.project.tracks);
  const [mode, setMode] = useLocal<Mode>('mode', 'video');
  const [left, setLeft] = useLocal<'lib' | 'ia' | 'cartoes'>('left', 'lib');
  const [right, setRight] = useLocal<'props' | 'code'>('right', 'props');
  const [draft, setDraft] = useState<Draft>(() => fresh(templateById('contador')!));
  const player = useMemo(() => new FrameCtl(), []);
  const fps = canvas.fps || 30;

  // Selecting a motion clip on the timeline opens it here.
  const selClip = useMemo(() => tracks.flatMap((t) => t.clips).find((c) => c.id === selected && c.motion), [tracks, selected]);
  useEffect(() => {
    if (selClip?.motion && selClip.id !== draft.clipId) setDraft({ ...selClip.motion, props: { ...(templateById(selClip.motion.tpl)?.defaults ?? {}), ...selClip.motion.props }, clipId: selClip.id });
  }, [selClip, draft.clipId]);
  // While a clip is edited, the viewer hides its rendered file (the live preview is drawn instead).
  useEffect(() => {
    motionHide.id = draft.clipId ?? '';
    st().seek(st().playhead);
    return () => {
      motionHide.id = '';
    };
  }, [draft.clipId]);

  const tpl = templateById(draft.tpl) ?? TEMPLATES[0]!;
  const props = useMemo(() => ({ ...draft.props, bg: mode === 'cena' ? String(draft.props.bg || '#0B0B0D') : '' }), [draft.props, mode]);
  const set = (patch: Record<string, unknown>) => setDraft((d) => ({ ...d, props: { ...d.props, ...patch } }));

  return (
    <div className="pk-page pk-motion">
      <Box
        className="mo-left"
        tabs={[
          ['lib', 'Biblioteca'],
          ['cartoes', 'Cartões'],
          ['ia', 'Gerar com IA'],
        ]}
        tab={left}
        onTab={(t) => setLeft(t as 'lib' | 'ia' | 'cartoes')}
      >
        {left === 'lib' ? <Library current={draft.tpl} onPick={(t) => setDraft(fresh(t, st().project.brand))} canvas={canvas} /> : left === 'cartoes' ? <HerkCards /> : <Generate onDraft={(d) => setDraft(d)} />}
      </Box>
      <Box
        className="mo-center"
        tabs={[
          ['video', 'Sobre o vídeo'],
          ['cena', 'Cena'],
        ]}
        tab={mode}
        onTab={(t) => setMode(t as Mode)}
        extra={<span className="pk-meta">{tpl.label} · {canvas.w}×{canvas.h}</span>}
      >
        <Stage mode={mode} draft={draft} props={props} fps={fps} player={player} onMove={(x, y) => set({ x, y })} onScale={(scale) => set({ scale })} onQuad={(quad) => set({ quad, warp: undefined })} />
      </Box>
      <Box
        className="mo-right"
        tabs={[
          ['props', 'Propriedades'],
          ['code', 'Código'],
        ]}
        tab={right}
        onTab={(t) => setRight(t as 'props' | 'code')}
      >
        {right === 'props' && <BrandBar onApply={(b) => set(brandProps(b))} />}
        {right === 'props' ? <Props tpl={tpl} draft={draft} mode={mode} onProps={set} onDur={(dur) => setDraft((d) => ({ ...d, dur }))} /> : <Code draft={draft} onDraft={setDraft} />}
        <Apply draft={draft} mode={mode} props={props} onDone={(clipId) => setDraft((d) => ({ ...d, clipId }))} onDraftProps={set} />
      </Box>
      <div className="pk-bottom">
        <MotionTimeline draft={draft} fps={fps} player={player} />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Library
function Library({ current, onPick, canvas }: { current: string; onPick: (t: MotionTemplate) => void; canvas: { w: number; h: number } }) {
  const [cat, setCat] = useLocal<string>('cat', 'Todos');
  const [hover, setHover] = useState<string | null>(null);
  const list = TEMPLATES.filter((t) => cat === 'Todos' || t.category === cat);
  // Thumbnails are 16:9 tiles; the graphics scale from the shorter side, so they read the same.
  const W = 960;
  const H = 540;
  void canvas;
  return (
    <div className="mo-lib">
      <div className="mo-chips" role="tablist" aria-label="Categorias">
        {CATS.map((c) => (
          <button key={c} className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>
            {c}
          </button>
        ))}
      </div>
      <div className="mo-grid">
        {list.map((t) => {
          const props = { ...t.defaults, x: 0.5, y: t.id === 'progresso' ? 0.9 : 0.5, scale: THUMB_SCALE[t.id] ?? 1.9 };
          const frames = Math.round(t.dur * 30);
          return (
            <button key={t.id} className={`mo-card${current === t.id ? ' on' : ''}`} onClick={() => onPick(t)} onMouseEnter={() => setHover(t.id)} onMouseLeave={() => setHover(null)} title={t.label}>
              <span className="mo-thumb">
                {hover === t.id ? (
                  <Player component={MotionView as never} inputProps={{ tpl: t.id, props }} durationInFrames={frames} compositionWidth={W} compositionHeight={H} fps={30} autoPlay loop style={{ width: '100%', height: '100%' }} />
                ) : (
                  <Thumbnail component={MotionView as never} inputProps={{ tpl: t.id, props }} frameToDisplay={Math.round(frames * (t.id === 'transicao' ? 0.5 : 0.8))} durationInFrames={frames} compositionWidth={W} compositionHeight={H} fps={30} style={{ width: '100%', height: '100%' }} />
                )}
              </span>
              <span className="mo-name">{t.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Gerar com IA
const WHO_LABEL: Record<string, string> = { claude: 'Claude', gemini: 'Gemini', gpt: 'ChatGPT' };

/** Claude, Gemini and ChatGPT each make one motion: a template filled in, or new code (sandboxed). */
function Generate({ onDraft }: { onDraft: (d: Draft) => void }) {
  const canvas = useEditor((s) => s.project.canvas);
  const [text, setText] = useLocal('prompt', '');
  const [who, setWho] = useLocal<string[]>('providers', ['claude', 'gemini', 'gpt']);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [results, setResults] = useState<MotionGenResult[]>([]);
  useEffect(() => window.ec.onMotionGenResult((r) => setResults((x) => [...x.filter((y) => y.provider !== r.provider), r])), []);
  const go = async () => {
    setBusy(true);
    setErr('');
    setResults([]);
    try {
      const catalogue = TEMPLATES.filter((t) => t.id !== 'custom').map((t) => ({ id: t.id, label: t.label, dur: t.dur, fields: [...t.fields, ...COMMON].map((f) => ({ k: f.k, label: f.label, type: f.type, options: f.options?.map((o) => o[0]) })), defaults: t.defaults }));
      const b = st().project.brand;
      const all = await window.ec.generateMotions(text, { providers: who, catalogue, canvas: { w: canvas.w, h: canvas.h }, style: b ? `Marca do cliente ${b.name}: cor principal ${b.primary}, fundo ${b.secondary}, texto ${b.text}, fonte ${b.font}. Usa estas cores e esta fonte.` : '' });
      setResults(all);
      if (!all.some((r) => r.ok)) setErr('Nenhuma IA devolveu um motion válido.');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const toDraft = (r: MotionGenResult): Draft | null => {
    const m = r.motion;
    const t = m && templateById(m.tpl);
    if (!m || !t) return null;
    return { tpl: t.id, props: { ...t.defaults, ...m.props }, dur: m.dur, clipId: null };
  };
  return (
    <div className="mo-gen">
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder="Ex.: contador 350 mil € a subir com brilho dourado e T3 em Setúbal por baixo" />
      <div className="mo-chips">
        {(['claude', 'gemini', 'gpt'] as const).map((p) => (
          <button key={p} className={who.includes(p) ? 'on' : ''} onClick={() => setWho(who.includes(p) ? who.filter((x) => x !== p) : [...who, p])}>
            {WHO_LABEL[p]}
          </button>
        ))}
      </div>
      <div className="mo-row2">
        <button className="btn primary" disabled={busy || !text.trim() || !who.length} onClick={go}>
          <Icon name="spark" /> {busy ? 'A gerar…' : `Gerar com ${who.length} IA${who.length === 1 ? '' : 's'}`}
        </button>
        {busy && (
          <button className="btn ghost" onClick={() => void window.ec.cancelGenerateMotions()}>
            Cancelar
          </button>
        )}
      </div>
      {err && <p className="panel-sub err">{err}</p>}
      <div className="mo-results">
        {results.map((r) => {
          const d = toDraft(r);
          const bad = d?.tpl === 'custom' ? checkMotionCode(String(d.props.code ?? '')) : null;
          return (
            <div key={r.provider} className="mo-result">
              <header>
                <strong>{r.label}</strong>
                <span className="pk-meta">{r.ms ? `${(r.ms / 1000).toFixed(0)} s` : ''}</span>
              </header>
              {r.ok && d ? (
                <button className="mo-card" onClick={() => onDraft(d)} title="Usar este" disabled={Boolean(bad)}>
                  <span className="mo-thumb">
                    <MotionFrame spec={{ tpl: d.tpl, props: { ...d.props, scale: Number(d.props.scale ?? 1) * (THUMB_SCALE[d.tpl] ?? 1.5), x: 0.5, y: d.tpl === 'progresso' ? 0.9 : 0.5 }, w: 960, h: 540, fps: 30, dur: d.dur }} />
                  </span>
                  <span className="mo-name">
                    {d.tpl === 'custom' ? 'Motion novo (código)' : templateById(d.tpl)?.label}
                    {bad ? ` · ${bad}` : r.motion?.why ? ` · ${r.motion.why}` : ''}
                  </span>
                </button>
              ) : (
                <p className="panel-sub err">{r.error}</p>
              )}
            </div>
          );
        })}
        {busy &&
          who
            .filter((p) => !results.some((r) => r.provider === p))
            .map((p) => (
              <div key={p} className="mo-result wait">
                <header>
                  <strong>{WHO_LABEL[p]}</strong>
                  <span className="pk-meta">a pensar…</span>
                </header>
                <span className="mo-thumb" />
              </div>
            ))}
      </div>
      <p className="panel-sub">Cada IA escolhe um modelo ou escreve um motion novo em código (corre isolado). Clica para editar e aplicar.</p>
    </div>
  );
}

/** The surface the motion is glued to: 4 corners to drag onto a wall, floor or façade. */
function QuadBox({ quad, onQuad }: { quad: [number, number][]; onQuad: (q: [number, number][]) => void }) {
  const drag = useRef<number | null>(null);
  const at = (e: RPointerEvent) => {
    const r = ((e.currentTarget as HTMLElement).parentElement as HTMLElement).getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / r.width) * 1000) / 1000, Math.round(((e.clientY - r.top) / r.height) * 1000) / 1000] as [number, number];
  };
  return (
    <>
      <svg className="mo-quad" viewBox="0 0 1 1" preserveAspectRatio="none">
        <polygon points={quad.map(([x, y]) => `${x},${y}`).join(' ')} />
      </svg>
      {quad.map(([x, y], i) => (
        <i
          key={i}
          className="mo-corner quad"
          style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
          title="Arrasta este canto para o canto da superfície"
          onPointerDown={(e) => {
            e.stopPropagation();
            drag.current = i;
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (drag.current === null) return;
            const q = quad.map((p) => [...p]) as [number, number][];
            q[drag.current] = at(e);
            onQuad(q);
          }}
          onPointerUp={() => (drag.current = null)}
        />
      ))}
    </>
  );
}

/** Corner handles around the graphic: dragging a corner scales it from its centre. */
function ScaleBox({ box, scale, cx, cy, onScale }: { box: NonNullable<GBox>; scale: number; cx: number; cy: number; onScale: (s: number) => void }) {
  const start = useRef<{ d: number; s: number } | null>(null);
  const corners: [number, number][] = [
    [box.x, box.y],
    [box.x + box.w, box.y],
    [box.x, box.y + box.h],
    [box.x + box.w, box.y + box.h],
  ];
  // Distance from the graphic's centre in pixels of the overlay.
  const dist = (e: RPointerEvent) => {
    const r = ((e.currentTarget as HTMLElement).parentElement as HTMLElement).getBoundingClientRect();
    return Math.hypot(e.clientX - (r.left + cx * r.width), e.clientY - (r.top + cy * r.height));
  };
  return (
    <>
      <div className="mo-box" style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }} />
      {corners.map(([x, y], i) => (
        <i
          key={i}
          className="mo-corner"
          style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
          title="Arrasta para escalar"
          onPointerDown={(e) => {
            e.stopPropagation();
            start.current = { d: Math.max(4, dist(e)), s: scale };
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!start.current) return;
            onScale(Math.round(Math.max(0.2, Math.min(4, (start.current.s * dist(e)) / start.current.d)) * 100) / 100);
          }}
          onPointerUp={() => (start.current = null)}
        />
      ))}
    </>
  );
}

// ------------------------------------------------------------------ Stage
function Stage({ mode, draft, props, fps, player, onMove, onScale, onQuad }: { mode: Mode; draft: Draft; props: Record<string, unknown>; fps: number; player: FrameCtl; onMove: (x: number, y: number) => void; onScale: (s: number) => void; onQuad: (q: [number, number][]) => void }) {
  const canvas = useEditor((s) => s.project.canvas);
  const wrap = useRef<HTMLDivElement>(null);
  const [rect, setRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const [playing, setPlaying] = useState(true);
  const [frame, setFrame] = useState(0);
  const frames = Math.max(1, Math.round(draft.dur * fps));

  // The Player sits exactly over the viewer's picture (or centred in the box for a scene).
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => {
      const box = el.getBoundingClientRect();
      const cv = mode === 'video' ? el.querySelector<HTMLCanvasElement>('.viewer .stage canvas') : null;
      if (cv) {
        const r = cv.getBoundingClientRect();
        // The canvas keeps the project's aspect inside its own box (object-fit contain).
        const k = Math.min(r.width / canvas.w, r.height / canvas.h);
        const w = canvas.w * k;
        const h = canvas.h * k;
        setRect({ left: r.left - box.left + (r.width - w) / 2, top: r.top - box.top + (r.height - h) / 2, width: w, height: h });
      } else {
        const H = box.height - 52;
        const k = Math.min((box.width - 16) / canvas.w, H / canvas.h);
        setRect({ left: (box.width - canvas.w * k) / 2, top: 8 + (H - canvas.h * k) / 2, width: canvas.w * k, height: canvas.h * k });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const t = window.setInterval(measure, 500);
    return () => (ro.disconnect(), window.clearInterval(t));
  }, [mode, canvas.w, canvas.h]);

  const [box, setBox] = useState<GBox>(null);
  useEffect(() => {
    const onFrame = (e: Event) => setFrame((e as CustomEvent<{ frame: number }>).detail.frame);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onBox = (e: Event) => setBox((e as CustomEvent<GBox>).detail);
    player.addEventListener('frameupdate', onFrame);
    player.addEventListener('play', onPlay);
    player.addEventListener('pause', onPause);
    player.addEventListener('box', onBox);
    return () => {
      player.removeEventListener('frameupdate', onFrame);
      player.removeEventListener('play', onPlay);
      player.removeEventListener('pause', onPause);
      player.removeEventListener('box', onBox);
    };
  }, [player]);

  // Drag the graphic: x/y are the centre of the graphic in the frame (0..1).
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const toFrac = (e: RPointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const px = Number(props.x ?? 0.5);
  const py = Number(props.y ?? 0.5);
  const clamp = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000;
  const vertical = canvas.h > canvas.w;

  return (
    <div className={`mo-stage ${mode}`} ref={wrap}>
      {mode === 'video' && (
        <div className="mo-under">
          <Viewer bare />
        </div>
      )}
      {rect && (
        <div className="mo-over" style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}>
          <MotionFrame spec={{ tpl: draft.tpl, props, w: canvas.w, h: canvas.h, fps, dur: draft.dur, boxes: true }} ctl={player} />
          {vertical && mode === 'video' && <div className="mo-safe" aria-hidden />}
          <div
            className="mo-drag"
            onPointerDown={(e) => {
              const f = toFrac(e);
              drag.current = { dx: px - f.x, dy: py - f.y };
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              const f = toFrac(e);
              let x = f.x + drag.current.dx;
              let y = f.y + drag.current.dy;
              if (e.shiftKey) Math.abs(x - px) > Math.abs(y - py) ? (y = py) : (x = px);
              if (Math.abs(x - 0.5) < 0.012) x = 0.5;
              onMove(clamp(x), clamp(y));
            }}
            onPointerUp={() => (drag.current = null)}
            title="Arrasta para mover (Shift: só num eixo)"
          >
            <i className="mo-handle" style={{ left: `${px * 100}%`, top: `${py * 100}%` }} />
          </div>
          {box && box.w > 0.01 && box.w < 1.2 && !Array.isArray(props.quad) && <ScaleBox box={box} scale={Number(props.scale ?? 1)} cx={px} cy={py} onScale={onScale} />}
          {Array.isArray(props.quad) && <QuadBox quad={props.quad as [number, number][]} onQuad={onQuad} />}
        </div>
      )}
      <div className="mo-transport">
        <span className="mo-tc">{fmtTime(frame / fps, fps)}</span>
        <button className="icon-btn" title="Início" onClick={() => player.seekTo(0)}>
          <Icon name="start" />
        </button>
        <button className="icon-btn play" title={playing ? 'Pausa' : 'Reproduzir'} onClick={() => player.toggle()}>
          <Icon name={playing ? 'pause' : 'play'} />
        </button>
        <input type="range" min={0} max={frames - 1} value={Math.min(frame, frames - 1)} onChange={(e) => (player.pause(), player.seekTo(Number(e.target.value)))} aria-label="Tempo do motion" />
        <span className="mo-tc">{fmtTime(draft.dur, fps)}</span>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Properties
function FieldRow({ f, value, onChange }: { f: Field; value: unknown; onChange: (v: unknown) => void }) {
  const id = `mo-${f.k}`;
  let input;
  if (f.type === 'color') input = <span className="mo-color"><input id={id} type="color" value={String(value || '#ffffff')} onChange={(e) => onChange(e.target.value.toUpperCase())} /><code>{String(value || '').toUpperCase()}</code></span>;
  else if (f.type === 'select') input = <select id={id} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>{f.options!.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
  else if (f.type === 'number') input = <input id={id} type="number" min={f.min} max={f.max} step={f.step ?? 0.1} value={value === undefined || value === '' ? '' : Number(value)} onChange={(e) => onChange(Number(e.target.value))} />;
  else if (f.type === 'bool') input = <input id={id} type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />;
  else if (f.type === 'longtext') input = <textarea id={id} rows={3} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />;
  else input = <input id={id} type="text" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />;
  return (
    <label className="mo-field" htmlFor={id}>
      <span>{f.label}</span>
      {input}
    </label>
  );
}

function Props({ tpl, draft, mode, onProps, onDur }: { tpl: MotionTemplate; draft: Draft; mode: Mode; onProps: (p: Record<string, unknown>) => void; onDur: (d: number) => void }) {
  const val = (k: string) => draft.props[k] ?? tpl.defaults[k] ?? (COMMON_DEFAULTS as Record<string, unknown>)[k];
  return (
    <div className="mo-props">
      {tpl.fields.map((f) => <FieldRow key={f.k} f={f} value={val(f.k)} onChange={(v) => onProps({ [f.k]: v })} />)}
      <div className="mo-sep" />
      {COMMON.map((f) => <FieldRow key={f.k} f={f} value={val(f.k)} onChange={(v) => onProps({ [f.k]: v })} />)}
      <FieldRow f={{ k: 'dur', label: 'Duração (s)', type: 'number', min: 0.5, max: 60, step: 0.1 }} value={draft.dur} onChange={(v) => onDur(Math.min(60, Math.max(0.5, Number(v) || 1)))} />
      {mode === 'cena' && <FieldRow f={{ k: 'bg', label: 'Fundo da cena', type: 'color' }} value={draft.props.bg || '#0B0B0D'} onChange={(v) => onProps({ bg: v })} />}
    </div>
  );
}
const COMMON_DEFAULTS = { color: '#D4AF37', textColor: '#FFFFFF', font: 'Montserrat', x: 0.5, y: 0.5, scale: 1, entrance: 'subir', exit: 'desvanecer', ease: 'apple_out' };

function Code({ draft, onDraft }: { draft: Draft; onDraft: (d: Draft) => void }) {
  const custom = draft.tpl === 'custom';
  const src = custom ? String(draft.props.code ?? '') : JSON.stringify({ tpl: draft.tpl, dur: draft.dur, props: draft.props }, null, 2);
  const [text, setText] = useState(src);
  const [err, setErr] = useState('');
  useEffect(() => setText(src), [src]);
  const toCode = () => {
    const t = templateById(draft.tpl);
    onDraft({ ...draft, tpl: 'custom', props: { ...draft.props, code: templateById('custom')!.defaults.code, text: draft.props.text ?? draft.props.title ?? t?.label } });
  };
  return (
    <div className="mo-code">
      <textarea
        spellCheck={false}
        value={text}
        onChange={(e) => {
          const v = e.target.value;
          setText(v);
          if (custom) {
            const bad = checkMotionCode(v);
            setErr(bad ?? '');
            if (!bad) onDraft({ ...draft, props: { ...draft.props, code: v } });
            return;
          }
          try {
            const j = JSON.parse(v) as Partial<MotionSpec>;
            if (!j.tpl || !templateById(j.tpl)) throw new Error('tpl desconhecido');
            onDraft({ tpl: j.tpl, dur: Number(j.dur) || 3, props: j.props ?? {}, clipId: draft.clipId });
            setErr('');
          } catch (x) {
            setErr((x as Error).message);
          }
        }}
      />
      {err ? <p className="panel-sub err">{err}</p> : <p className="panel-sub">{custom ? 'function Motion(p) em JSX, sem imports: React, Remotion e o kit (Stage, useProgress, useUnit, glass, metal…).' : `Modelo ${draft.tpl}: propriedades em JSON.`}</p>}
      {!custom && (
        <button className="btn ghost" onClick={toCode}>
          Escrever um motion em código
        </button>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Apply
function Apply({ draft, mode, props, onDone, onDraftProps }: { draft: Draft; mode: Mode; props: Record<string, unknown>; onDone: (clipId: string) => void; onDraftProps: (p: Record<string, unknown>) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => window.ec.onMotionProgress((p) => setBusy(p.stage === 'bundle' ? `A preparar o motor… ${Math.round(p.progress * 100)} %` : `A renderizar… ${Math.round(p.progress * 100)} %`)), []);
  const spec = (): MotionSpec => ({ tpl: draft.tpl, props: mode === 'cena' ? { ...draft.props, bg: props.bg } : draft.props, dur: draft.dur });
  const apply = async () => {
    setBusy('A preparar…');
    try {
      const r = await applyMotion(spec(), { clipId: draft.clipId, scene: mode === 'cena' });
      st().setStatus(draft.clipId ? 'Motion atualizado no reel.' : mode === 'cena' ? 'Cena posta na timeline.' : 'Motion aplicado ao reel (pista Motion).');
      onDone(r.clipId);
    } catch (e) {
      st().setStatus((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const exportScene = async () => {
    setBusy('A preparar…');
    try {
      const out = await renderMotion(cleanSpec(spec()), true);
      await window.ec.reveal(out.file);
      st().setStatus(`Cena exportada: ${out.file}`);
    } catch (e) {
      st().setStatus((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const [raea, setRaea] = useState(false);
  const [engine, setEngine] = useState(motionEngine());
  useEffect(() => void window.ec.hasRaea().then(setRaea), []);
  return (
    <div className="mo-apply">
      {raea && (
        <label className="mo-field">
          <span>Motor</span>
          <select
            value={engine}
            onChange={(e) => {
              const v = e.target.value === 'raea' ? 'raea' : 'remotion';
              setEngine(v);
              try {
                localStorage.setItem('cinemex.motion.engine', v);
              } catch {
                /* private mode */
              }
            }}
          >
            <option value="remotion">Remotion</option>
            <option value="raea">raea (GPU, experimental)</option>
          </select>
        </label>
      )}
      {busy && <p className="panel-sub">{busy}</p>}
      <button className="btn primary big" disabled={Boolean(busy)} onClick={apply}>
        <Icon name="export" /> {draft.clipId ? 'Atualizar no reel' : 'Aplicar ao reel'}
      </button>
      {mode === 'cena' && (
        <button className="btn" disabled={Boolean(busy)} onClick={exportScene}>
          Exportar cena (MP4)
        </button>
      )}
      {mode === 'video' && <GlueButtons draft={draft} busy={Boolean(busy)} setBusy={setBusy} onDraft={onDraftProps} />}
      {draft.clipId && <PinButtons clipId={draft.clipId} busy={Boolean(busy)} setBusy={setBusy} />}
      {draft.clipId && mode === 'video' && (
        <button
          className="btn"
          disabled={Boolean(busy)}
          title="Recorta a pessoa do vídeo por baixo: o motion (e as legendas) passam atrás dela"
          onClick={async () => {
            setBusy('A recortar a pessoa…');
            try {
              await motionBehindPerson(draft.clipId!);
            } catch (e) {
              st().setStatus((e as Error).message);
            } finally {
              setBusy(null);
            }
          }}
        >
          Atrás da pessoa
        </button>
      )}
      {!draft.clipId && draft.tpl === 'anel3d' && mode === 'video' && (
        <button
          className="btn"
          disabled={Boolean(busy)}
          title="Duas camadas: a metade de trás do anel atrás da pessoa e a da frente à frente dela"
          onClick={async () => {
            setBusy('A pôr o anel à volta da pessoa…');
            try {
              await ringAroundPerson({ tpl: draft.tpl, props: draft.props, dur: draft.dur });
            } catch (e) {
              st().setStatus((e as Error).message);
            } finally {
              setBusy(null);
            }
          }}
        >
          Anel à volta da pessoa
        </button>
      )}
      {draft.clipId && (
        <button className="btn ghost" onClick={() => (st().select(null), (motionHide.id = ''))}>
          Novo motion
        </button>
      )}
    </div>
  );
}

/** Glue the motion to a surface in perspective (4 corners), then follow that surface. */
function GlueButtons({ draft, busy, setBusy, onDraft }: { draft: Draft; busy: boolean; setBusy: (s: string | null) => void; onDraft: (p: Record<string, unknown>) => void }) {
  const glued = Array.isArray(draft.props.quad);
  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      st().setStatus((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="mo-row2">
      {!glued ? (
        <button className="btn" disabled={busy} title="O motion fica dentro de 4 cantos que arrastas para uma parede, chão ou fachada (perspetiva)" onClick={() => onDraft({ quad: DEFAULT_QUAD })}>
          Colar a uma superfície
        </button>
      ) : (
        <>
          {draft.clipId && (
            <button className="btn" disabled={busy} title="Segue a superfície no vídeo por baixo: o motion fica colado nela, em perspetiva. Mantém-no dentro de um só plano." onClick={() => void run('A seguir a superfície…', () => glueMotion(draft.clipId!))}>
              Seguir a superfície
            </button>
          )}
          <button className="btn ghost" disabled={busy} onClick={() => (draft.clipId ? void run('A tirar a perspetiva…', () => unglueMotion(draft.clipId!)) : undefined, onDraft({ quad: undefined, warp: undefined }))}>
            Tirar perspetiva
          </button>
        </>
      )}
    </div>
  );
}

/** Pin the motion to the scene (track the picture under it) or release it. */
function PinButtons({ clipId, busy, setBusy }: { clipId: string; busy: boolean; setBusy: (s: string | null) => void }) {
  const pinned = useEditor((s) => Boolean(s.project.tracks.flatMap((t) => t.clips).find((c) => c.id === clipId)?.keyframes?.px?.length));
  return (
    <div className="mo-row2">
      <button
        className="btn"
        disabled={busy}
        title="O motion acompanha o cenário por baixo (como um letreiro preso no céu). Mantém-no dentro de um só plano."
        onClick={async () => {
          setBusy('A seguir o cenário…');
          try {
            await pinMotion(clipId);
          } catch (e) {
            st().setStatus((e as Error).message);
          } finally {
            setBusy(null);
          }
        }}
      >
        {pinned ? 'Seguir de novo' : 'Prender ao cenário'}
      </button>
      {pinned && (
        <button className="btn ghost" disabled={busy} onClick={() => (unpinMotion(clipId), st().setStatus('Motion solto do cenário.'))}>
          Soltar
        </button>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Bottom: timing + Motion track
function MotionTimeline({ draft, fps, player }: { draft: Draft; fps: number; player: FrameCtl }) {
  const tracks = useEditor((s) => s.project.tracks);
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    const f = (e: Event) => setFrame((e as CustomEvent<{ frame: number }>).detail.frame);
    player.addEventListener('frameupdate', f);
    return () => player.removeEventListener('frameupdate', f);
  }, [player]);
  const d = draft.dur;
  const inD = Math.min(d / 2, Number(draft.props.inDur ?? 0.6));
  const outD = Math.min(d / 2, Number(draft.props.outDur ?? 0.4));
  const pos = (t: number) => `${(t / d) * 100}%`;
  const rows: { label: string; from: number; to: number; cls: string; keys: number[] }[] = [
    { label: 'Entrada', from: 0, to: inD, cls: 'in', keys: [0, inD] },
    { label: 'Ativo', from: inD, to: d - outD, cls: 'hold', keys: [inD, d - outD] },
    { label: 'Saída', from: d - outD, to: d, cls: 'out', keys: [d - outD, d] },
  ];
  const motions = tracks.flatMap((t) => t.clips.filter((c) => c.motion).map((c) => ({ c, t })));
  const ticks = Array.from({ length: Math.floor(d) + 1 }, (_, i) => i);
  return (
    <Box className="mo-tl" title="Motion" extra={<span className="pk-meta">{motions.length} na timeline · clica num para editar</span>}>
      <div className="mo-rows">
        <div className="mo-ruler">
          <span />
          <div>
            {ticks.map((s) => (
              <b key={s} style={{ left: pos(s) }}>
                {s} s
              </b>
            ))}
            <i className="mo-ph" style={{ left: pos(frame / fps) }} />
          </div>
        </div>
        {rows.map((r) => (
          <div key={r.label} className="mo-row">
            <span>{r.label}</span>
            <div onClick={(e) => {
              const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
              player.seekTo(Math.round(((e.clientX - b.left) / b.width) * d * fps));
            }}>
              <em className={r.cls} style={{ left: pos(r.from), width: `${((r.to - r.from) / d) * 100}%` }} />
              {r.keys.map((k, i) => <i key={i} style={{ left: pos(k) }} />)}
              <i className="mo-ph" style={{ left: pos(frame / fps) }} />
            </div>
          </div>
        ))}
        <div className="mo-row reel">
          <span>No reel</span>
          <div className="mo-chips">
            {motions.map(({ c }) => (
              <button key={c.id} className={draft.clipId === c.id ? 'on' : ''} onClick={() => (st().select(c.id), st().seek(c.start))}>
                {templateById(c.motion!.tpl)?.label ?? c.motion!.tpl} · {fmtTime(c.start, fps)}
              </button>
            ))}
            {!motions.length && <span className="panel-sub">Ainda sem motions no reel.</span>}
          </div>
        </div>
      </div>
    </Box>
  );
}
