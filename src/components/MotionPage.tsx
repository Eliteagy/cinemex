// Motion page (docs/design/motion-PLAN.md, mock motion-mock.png): motion design with Remotion.
// Left: library of templates / "Gerar com IA". Centre: the live motion (Remotion Player) over the
// project's frame ("Sobre o vídeo") or on its own background ("Cena"); drag it to place it.
// Right: properties from the template's fields. Bottom: the motion's timing and the Motion track.
// "Aplicar ao reel" renders the motion (electron/motion.cjs, cached) and puts the file on the timeline.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Player, Thumbnail, type PlayerRef } from '@remotion/player';
import { useEditor } from '../store';
import { importPaths } from '../actions';
import { end, fmtTime } from '../lib/project';
import { motionHide } from '../engine/player';
import { Viewer } from './Viewer';
import { Box } from './Pages';
import { Icon } from './Icon';
import { MotionView } from '../../motion/view';
import { COMMON, TEMPLATES, templateById, type Field, type MotionCategory, type MotionTemplate } from '../../motion/templates';
import type { Clip, MotionSpec } from '../types';

const st = useEditor.getState;
/** Size of each template in the 16:9 library tiles (graphics scale from the shorter side). */
const THUMB_SCALE: Record<string, number> = { titulo: 1.25, lower: 1.5, lista: 1.4, icones: 1.35, logo: 1.2, mapa: 1.15, seta: 1.6, cta: 1.6, progresso: 1, transicao: 1, contador: 1.6, cartao: 1.6 };
const CATS: ('Todos' | MotionCategory)[] = ['Todos', 'Títulos', 'Lower thirds', 'Números', 'Imobiliário', 'Ícones', 'Setas', 'CTA', 'Transições'];
type Mode = 'video' | 'cena';

/** The motion being edited: a template, its props, length, and the timeline clip it came from (if any). */
interface Draft extends MotionSpec {
  clipId: string | null;
}
const fresh = (t: MotionTemplate): Draft => ({ tpl: t.id, props: { ...t.defaults }, dur: t.dur, clipId: null });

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
  const [left, setLeft] = useLocal<'lib' | 'ia'>('left', 'lib');
  const [right, setRight] = useLocal<'props' | 'code'>('right', 'props');
  const [draft, setDraft] = useState<Draft>(() => fresh(templateById('contador')!));
  const player = useRef<PlayerRef>(null);
  const fps = canvas.fps || 30;

  // Selecting a motion clip on the timeline opens it here.
  const selClip = useMemo(() => tracks.flatMap((t) => t.clips).find((c) => c.id === selected && c.motion), [tracks, selected]);
  useEffect(() => {
    if (selClip?.motion && selClip.id !== draft.clipId) setDraft({ ...selClip.motion, props: { ...selClip.motion.props }, clipId: selClip.id });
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
          ['ia', 'Gerar com IA'],
        ]}
        tab={left}
        onTab={(t) => setLeft(t as 'lib' | 'ia')}
      >
        {left === 'lib' ? <Library current={draft.tpl} onPick={(t) => setDraft(fresh(t))} canvas={canvas} /> : <Generate onDraft={(d) => setDraft(d)} />}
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
        <Stage mode={mode} draft={draft} props={props} fps={fps} player={player} onMove={(x, y) => set({ x, y })} />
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
        {right === 'props' ? <Props tpl={tpl} draft={draft} mode={mode} onProps={set} onDur={(dur) => setDraft((d) => ({ ...d, dur }))} /> : <Code draft={draft} onDraft={setDraft} />}
        <Apply draft={draft} mode={mode} props={props} onDone={(clipId) => setDraft((d) => ({ ...d, clipId }))} />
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
/** Claude picks the template that fits the request and fills its texts, colours and timing. */
function Generate({ onDraft }: { onDraft: (d: Draft) => void }) {
  const [text, setText] = useLocal('prompt', '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [results, setResults] = useState<Draft[]>([]);
  const go = async () => {
    setBusy(true);
    setErr('');
    try {
      const catalogue = TEMPLATES.map((t) => ({ id: t.id, label: t.label, dur: t.dur, fields: [...t.fields, ...COMMON].map((f) => ({ k: f.k, label: f.label, type: f.type, options: f.options?.map((o) => o[0]) })), defaults: t.defaults }));
      const prompt = `És motion designer de um editor de vídeo (Remotion). Pedido do utilizador: "${text.trim()}".
Modelos disponíveis (JSON): ${JSON.stringify(catalogue)}
Escolhe até 3 propostas DIFERENTES (modelos, cores ou estilo diferentes) que cumpram o pedido. Usa só campos que existem no modelo; textos em português de Portugal; cores #RRGGBB; x e y de 0 a 1 (centro do grafismo no ecrã 9:16; y 0.72 = terço de baixo); dur em segundos.
Responde SÓ com JSON: {"options":[{"tpl":"id","dur":3,"props":{...},"why":"uma frase"}]}`;
      const r = (await window.ec.aiAsk(prompt, { model: 'sonnet' })) as { options?: { tpl: string; dur?: number; props?: Record<string, unknown> }[] };
      const ok = (r.options ?? [])
        .filter((o) => templateById(o.tpl))
        .slice(0, 3)
        .map((o) => {
          const t = templateById(o.tpl)!;
          const allowed = new Set([...t.fields, ...COMMON].map((f) => f.k));
          const props = Object.fromEntries(Object.entries(o.props ?? {}).filter(([k]) => allowed.has(k)));
          return { tpl: t.id, props: { ...t.defaults, ...props }, dur: Math.min(60, Math.max(0.5, Number(o.dur) || t.dur)), clipId: null } satisfies Draft;
        });
      if (!ok.length) throw new Error('A IA não devolveu nenhuma proposta válida.');
      setResults(ok);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mo-gen">
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder="Ex.: contador 350 mil € a subir com brilho dourado e T3 em Setúbal por baixo" />
      <button className="btn primary" disabled={busy || !text.trim()} onClick={go}>
        <Icon name="spark" /> {busy ? 'A gerar…' : 'Gerar 3 propostas'}
      </button>
      {err && <p className="panel-sub err">{err}</p>}
      <div className="mo-grid">
        {results.map((d, i) => {
          const t = templateById(d.tpl)!;
          const frames = Math.round(d.dur * 30);
          return (
            <button key={i} className="mo-card" onClick={() => onDraft(d)} title="Usar esta">
              <span className="mo-thumb">
                <Player component={MotionView as never} inputProps={{ tpl: d.tpl, props: { ...d.props, scale: Number(d.props.scale ?? 1) * (THUMB_SCALE[d.tpl] ?? 1.5), x: 0.5, y: d.tpl === 'progresso' ? 0.9 : 0.5 } }} durationInFrames={frames} compositionWidth={960} compositionHeight={540} fps={30} autoPlay loop style={{ width: '100%', height: '100%' }} />
              </span>
              <span className="mo-name">
                {i + 1}. {t.label}
              </span>
            </button>
          );
        })}
      </div>
      <p className="panel-sub">A IA escolhe o modelo e preenche textos, cores e tempos. Clica numa proposta para a editar.</p>
    </div>
  );
}

// ------------------------------------------------------------------ Stage
function Stage({ mode, draft, props, fps, player, onMove }: { mode: Mode; draft: Draft; props: Record<string, unknown>; fps: number; player: React.RefObject<PlayerRef | null>; onMove: (x: number, y: number) => void }) {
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

  useEffect(() => {
    const p = player.current;
    if (!p) return;
    const onFrame = (e: { detail: { frame: number } }) => setFrame(e.detail.frame);
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    p.addEventListener('frameupdate', onFrame);
    p.addEventListener('play', onPlay);
    p.addEventListener('pause', onPause);
    return () => {
      p.removeEventListener('frameupdate', onFrame);
      p.removeEventListener('play', onPlay);
      p.removeEventListener('pause', onPause);
    };
  });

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
          <Player
            ref={player}
            component={MotionView as never}
            inputProps={{ tpl: draft.tpl, props }}
            durationInFrames={frames}
            compositionWidth={canvas.w}
            compositionHeight={canvas.h}
            fps={fps}
            autoPlay
            loop
            acknowledgeRemotionLicense
            style={{ width: '100%', height: '100%' }}
          />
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
        </div>
      )}
      <div className="mo-transport">
        <span className="mo-tc">{fmtTime(frame / fps, fps)}</span>
        <button className="icon-btn" title="Início" onClick={() => player.current?.seekTo(0)}>
          <Icon name="start" />
        </button>
        <button className="icon-btn play" title={playing ? 'Pausa' : 'Reproduzir'} onClick={() => player.current?.toggle()}>
          <Icon name={playing ? 'pause' : 'play'} />
        </button>
        <input type="range" min={0} max={frames - 1} value={Math.min(frame, frames - 1)} onChange={(e) => (player.current?.pause(), player.current?.seekTo(Number(e.target.value)))} aria-label="Tempo do motion" />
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
  const val = (k: string) => draft.props[k] ?? (COMMON_DEFAULTS as Record<string, unknown>)[k];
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
  const [text, setText] = useState(() => JSON.stringify({ tpl: draft.tpl, dur: draft.dur, props: draft.props }, null, 2));
  const [err, setErr] = useState('');
  useEffect(() => setText(JSON.stringify({ tpl: draft.tpl, dur: draft.dur, props: draft.props }, null, 2)), [draft.tpl, draft.dur, draft.props]);
  return (
    <div className="mo-code">
      <textarea
        spellCheck={false}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          try {
            const j = JSON.parse(e.target.value) as Partial<MotionSpec>;
            if (!j.tpl || !templateById(j.tpl)) throw new Error('tpl desconhecido');
            onDraft({ tpl: j.tpl, dur: Number(j.dur) || 3, props: j.props ?? {}, clipId: draft.clipId });
            setErr('');
          } catch (x) {
            setErr((x as Error).message);
          }
        }}
      />
      {err ? <p className="panel-sub err">{err}</p> : <p className="panel-sub">Componente: motion/templates.tsx · {draft.tpl}</p>}
    </div>
  );
}

// ------------------------------------------------------------------ Apply
function Apply({ draft, mode, props, onDone }: { draft: Draft; mode: Mode; props: Record<string, unknown>; onDone: (clipId: string) => void }) {
  const canvas = useEditor((s) => s.project.canvas);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => window.ec.onMotionProgress((p) => setBusy(p.stage === 'bundle' ? `A preparar o motor… ${Math.round(p.progress * 100)} %` : `A renderizar… ${Math.round(p.progress * 100)} %`)), []);
  const render = async () => {
    setBusy('A preparar…');
    try {
      return await window.ec.renderMotion({ tpl: draft.tpl, props, w: canvas.w, h: canvas.h, fps: canvas.fps || 30, dur: draft.dur });
    } finally {
      setBusy(null);
    }
  };
  const apply = async () => {
    try {
      const out = await render();
      const imp = await importPaths([out.file]);
      const m = imp.media[0] ?? st().project.media.find((x) => x.path === out.file);
      if (!m) throw new Error(imp.errors?.join(' · ') || 'Não consegui importar o motion.');
      const spec: MotionSpec = { tpl: draft.tpl, props: draft.props, dur: draft.dur };
      const s = st();
      const old = draft.clipId ? s.project.tracks.flatMap((t) => t.clips).find((c) => c.id === draft.clipId) : null;
      if (old) {
        s.updateClip(old.id, { mediaId: m.id, in: 0, out: Math.min(m.duration, draft.dur), motion: spec });
        s.setStatus('Motion atualizado no reel.');
        onDone(old.id);
        return;
      }
      let track = s.project.tracks.find((t) => t.kind === 'video' && t.name === 'Motion');
      const start = s.playhead;
      const busyAt = (t: { clips: Clip[] }) => t.clips.some((c) => c.start < start + draft.dur - 0.001 && end(c) > start + 0.001);
      if (!track || busyAt(track)) {
        const id = s.addTrack('video', track ? undefined : 'Motion');
        track = st().project.tracks.find((t) => t.id === id)!;
      }
      const id = st().addClip(m.id, { trackId: track.id, start, in: 0, out: Math.min(m.duration, draft.dur) });
      st().updateClip(id, { motion: spec, fit: 'fill' });
      st().setStatus(mode === 'cena' ? 'Cena posta na timeline.' : 'Motion aplicado ao reel (pista Motion).');
      onDone(id);
    } catch (e) {
      st().setStatus((e as Error).message);
    }
  };
  const exportScene = async () => {
    try {
      const out = await render();
      await window.ec.reveal(out.file);
      st().setStatus(`Cena exportada: ${out.file}`);
    } catch (e) {
      st().setStatus((e as Error).message);
    }
  };
  return (
    <div className="mo-apply">
      {busy && <p className="panel-sub">{busy}</p>}
      <button className="btn primary big" disabled={Boolean(busy)} onClick={apply}>
        <Icon name="export" /> {draft.clipId ? 'Atualizar no reel' : 'Aplicar ao reel'}
      </button>
      {mode === 'cena' && (
        <button className="btn" disabled={Boolean(busy)} onClick={exportScene}>
          Exportar cena (MP4)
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

// ------------------------------------------------------------------ Bottom: timing + Motion track
function MotionTimeline({ draft, fps, player }: { draft: Draft; fps: number; player: React.RefObject<PlayerRef | null> }) {
  const tracks = useEditor((s) => s.project.tracks);
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    const p = player.current;
    if (!p) return;
    const f = (e: { detail: { frame: number } }) => setFrame(e.detail.frame);
    p.addEventListener('frameupdate', f);
    return () => p.removeEventListener('frameupdate', f);
  });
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
              player.current?.seekTo(Math.round(((e.clientX - b.left) / b.width) * d * fps));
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
