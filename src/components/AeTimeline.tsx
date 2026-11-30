// The timeline drawn like After Effects: one row per layer (each clip), numbered from the front,
// twirled open to its Transform properties with their keyframes on their own rows, a work area on
// the ruler (B / N) and a graph editor (Shift+F3). The data is the same project: a layer is a clip,
// its properties are the clip's keyframes (px/py, scale, rotate, opacity, zoom).
import { useMemo, useRef, useState } from 'react';
import { useEditor } from '../store';
import { dur, end, findClip, fmtTime, isText, projectDuration, r3, speedOf } from '../lib/project';
import { propAt } from '../lib/anim.js';
import { aeLayers } from '../lib/tlstyles.js';
import { useTl, type AeShow, type KfRef } from '../tlstyle';
import { afterEdit } from '../keys';
import { Icon } from './Icon';
import type { Clip, Ease, KeyProp, Track } from '../types';

const LEFT = 360;
type Group = { k: Exclude<AeShow, 'all' | 'keyed'> | 'zoom'; label: string; props: KeyProp[]; perPx: number; fmt: (v: number[], W: number, H: number) => string };
const GROUPS: Group[] = [
  { k: 'position', label: 'Posição', props: ['px', 'py'], perPx: 0, fmt: (v, W, H) => `${Math.round((0.5 + v[0]!) * W)}, ${Math.round((0.5 + v[1]!) * H)}` },
  { k: 'scale', label: 'Escala', props: ['scale'], perPx: 0.005, fmt: (v) => `${Math.round(v[0]! * 1000) / 10} %` },
  { k: 'rotation', label: 'Rotação', props: ['rotate'], perPx: 0.5, fmt: (v) => `${v[0]!.toFixed(1)}°` },
  { k: 'opacity', label: 'Opacidade', props: ['opacity'], perPx: 0.005, fmt: (v) => `${Math.round(v[0]! * 100)} %` },
  { k: 'zoom', label: 'Zoom do enquadramento', props: ['zoom'], perPx: 0.005, fmt: (v) => `${Math.round(v[0]! * 100)} %` },
];
const DEF: Record<KeyProp, number> = { zoom: 1, x: 0, y: 0, rotate: 0, opacity: 1, scale: 1, px: 0, py: 0 };
const LIM: Record<KeyProp, [number, number]> = { zoom: [1, 4], x: [-0.5, 0.5], y: [-0.5, 0.5], rotate: [-180, 180], opacity: [0, 1], scale: [0.02, 4], px: [-1.5, 1.5], py: [-1.5, 1.5] };
const st = useEditor.getState;

/** Animated = the stopwatch is on: two keyframes or more, or one after the start (one at 0 is a fixed value). */
const armed = (c: Clip, prop: KeyProp) => {
  const l = c.keyframes?.[prop];
  return (l?.length ?? 0) >= 2 || (l?.length === 1 && l[0]!.t > 0.02);
};
const keyable = (c: Clip) => Boolean(c.mediaId || c.null);
const roleColor = (c: Clip, t: Track) => (t.kind === 'audio' ? 'var(--c-music)' : isText(c) ? 'var(--c-caption)' : c.gen ? 'var(--c-fx)' : 'var(--c-video)');
const easeClass = (e?: Ease) => (e === 'hold' ? 'hold' : e === 'linear' ? 'lin' : e && e !== 'smooth' ? 'easy' : 'smooth');

/** Value of one property at the playhead, a fixed value when not animated. */
function valueNow(c: Clip, prop: KeyProp, playhead: number) {
  return propAt(c, prop, Math.max(0, Math.min(dur(c), playhead - c.start)), DEF[prop]);
}
/** Sets a property at the playhead: a keyframe when animated, else the fixed value. */
function setProp(c: Clip, prop: KeyProp, v: number) {
  const s = st();
  const val = r3(Math.max(LIM[prop][0], Math.min(LIM[prop][1], v)));
  if (armed(c, prop)) s.setKeyframe(c.id, prop, Math.max(c.start, Math.min(end(c), s.playhead)), val);
  else
    s.commit((p) => {
      const f = findClip(p, c.id);
      if (f) (f.clip.keyframes ??= {})[prop] = [{ t: 0, v: val }];
    });
}
/** The stopwatch: on = a keyframe at the playhead (and one at the start so the value travels); off = the value now, fixed. */
function stopwatch(c: Clip, g: Group) {
  const s = st();
  const on = g.props.some((p) => armed(c, p));
  if (on) {
    s.commit((p) => {
      const f = findClip(p, c.id);
      if (!f?.clip.keyframes) return;
      for (const prop of g.props) f.clip.keyframes[prop] = [{ t: 0, v: r3(valueNow(c, prop, s.playhead)) }];
    });
    return;
  }
  for (const prop of g.props) {
    const v = valueNow(c, prop, s.playhead);
    if (s.playhead - c.start > 0.05) s.setKeyframe(c.id, prop, c.start, v);
    s.setKeyframe(c.id, prop, Math.max(c.start + 0.05, Math.min(end(c), s.playhead)), v);
  }
}

export function AeTimeline() {
  const project = useEditor((s) => s.project);
  const zoom = useEditor((s) => s.zoom);
  const playhead = useEditor((s) => s.playhead);
  const selected = useEditor((s) => s.selected);
  const markIn = useEditor((s) => s.markIn);
  const markOut = useEditor((s) => s.markOut);
  const show = useTl((s) => s.aeShow);
  const open = useTl((s) => s.aeOpen);
  const graph = useTl((s) => s.graph);
  const kfSel = useTl((s) => s.kfSel);
  const scroll = useRef<HTMLDivElement>(null);
  const [graphGroup, setGraphGroup] = useState<Group['k']>('position');
  const [sx, setSx] = useState(0);
  const fps = project.canvas.fps || 30;
  const W = project.canvas.w;
  const H = project.canvas.h;
  const total = projectDuration(project);
  const width = Math.max((total + 20) * zoom, 2000);
  const layers = useMemo(() => aeLayers(project), [project]);
  const media = useMemo(() => new Map(project.media.map((m) => [m.id, m])), [project.media]);

  const timeAt = (clientX: number) => {
    const el = scroll.current!;
    return Math.max(0, (clientX - el.getBoundingClientRect().left - LEFT + el.scrollLeft) / zoom);
  };
  const scrub = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    st().seek(timeAt(e.clientX));
    const move = (ev: PointerEvent) => st().seek(timeAt(ev.clientX));
    const up = () => (removeEventListener('pointermove', move), removeEventListener('pointerup', up));
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  /** Window-followed drag; `fn(dt)` gets the seconds moved since the press. */
  const follow = (e: React.PointerEvent, fn: (dt: number) => void, done?: () => void) => {
    const x0 = e.clientX;
    const move = (ev: PointerEvent) => fn((ev.clientX - x0) / zoom);
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      done?.();
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };

  // ---------------------------------------------------------------- layer bar: move and trim
  const onBar = (e: React.PointerEvent, c: Clip, t: Track, kind: 'move' | 'left' | 'right') => {
    e.stopPropagation();
    if (e.button !== 0) return;
    st().select(c.id);
    if (t.locked) return st().setStatus(`A pista ${t.name} está bloqueada`);
    if (kind === 'move' && st().posLock) return;
    const o = { start: c.start, in: c.in, out: c.out, speed: speedOf(c) };
    const m = c.mediaId ? media.get(c.mediaId) : undefined;
    const max = m && m.kind !== 'image' ? m.duration : 3600;
    const src = Boolean(c.mediaId);
    st().beginGesture();
    follow(
      e,
      (dt) =>
        st().live((p) => {
          const f = findClip(p, c.id);
          if (!f) return;
          const x = f.clip;
          if (kind === 'move') x.start = r3(Math.max(0, o.start + dt));
          else if (kind === 'left') {
            let ns = Math.max(0, o.start + dt);
            let nin = o.in + (ns - o.start) * o.speed;
            if (src && nin < 0) (ns -= nin / o.speed, (nin = 0));
            if (nin > o.out - 0.1) (ns -= (nin - (o.out - 0.1)) / o.speed, (nin = o.out - 0.1));
            x.start = r3(ns);
            if (src) x.in = r3(nin);
            else x.out = r3(o.out - (ns - o.start));
          } else x.out = r3(Math.max(x.in + 0.1, Math.min(max, o.in + ((o.out - o.in) / o.speed + dt) * o.speed)));
        }),
      () => {
        st().live((p) => p.tracks.forEach((tr) => tr.clips.sort((a, b) => a.start - b.start)));
        afterEdit();
      },
    );
  };

  // ---------------------------------------------------------------- keyframes: select, drag, delete
  const isSel = (c: Clip, prop: KeyProp, t: number) => kfSel.some((k) => k.clipId === c.id && k.prop === prop && Math.abs(k.t - t) < 0.005);
  const onKey = (e: React.PointerEvent, c: Clip, g: Group, t: number) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    st().select(c.id);
    const mine: KfRef[] = g.props.filter((p) => c.keyframes?.[p]?.some((k) => Math.abs(k.t - t) < 0.005)).map((prop) => ({ clipId: c.id, prop, t }));
    const already = mine.every((k) => isSel(c, k.prop, k.t));
    const sel = e.shiftKey ? (already ? kfSel.filter((k) => !mine.some((m) => m.clipId === k.clipId && m.prop === k.prop && Math.abs(m.t - k.t) < 0.005)) : [...kfSel, ...mine]) : already ? kfSel : mine;
    useTl.getState().setKfSel(sel);
    // Drag: every selected keyframe moves by the same time.
    const moving = sel.length ? sel : mine;
    let started = false;
    let last = 0;
    follow(
      e,
      (dt) => {
        const step = Math.round(dt * fps) / fps;
        if (Math.abs(step) < 1e-6 && !started) return;
        if (!started) (st().beginGesture(), (started = true));
        const d = step - last;
        last = step;
        st().live((p) => {
          for (const k of moving) {
            const f = findClip(p, k.clipId);
            const kf = f?.clip.keyframes?.[k.prop]?.find((x) => Math.abs(x.t - k.t) < 0.005);
            if (!f || !kf) continue;
            kf.t = r3(Math.max(0, Math.min(dur(f.clip), kf.t + d)));
            k.t = kf.t;
          }
          for (const k of moving) findClip(p, k.clipId)?.clip.keyframes?.[k.prop]?.sort((a, b) => a.t - b.t);
        });
        useTl.getState().setKfSel([...moving]);
      },
      () => {
        if (!started) st().seek(c.start + t);
      },
    );
  };
  const setEase = (ease: Ease) => {
    const sel = useTl.getState().kfSel;
    if (!sel.length) return st().setStatus('Escolhe keyframes (clique, Shift + clique)');
    for (const k of sel) {
      const c = st().project.tracks.flatMap((t) => t.clips).find((x) => x.id === k.clipId);
      if (c) st().setKeyframeEase(c.id, k.prop, c.start + k.t, ease);
    }
  };

  // ---------------------------------------------------------------- ticks
  const step = zoom > 160 ? 0.5 : zoom > 60 ? 1 : zoom > 25 ? 2 : zoom > 12 ? 5 : 10;
  const major = step * 5;
  const ticks = [];
  for (let t = 0; t * zoom < width; t += step) {
    const isMajor = Math.abs(t / major - Math.round(t / major)) < 1e-6;
    ticks.push(
      <div key={t} className={`tick${isMajor ? ' major' : ''}`} style={{ left: t * zoom, top: isMajor ? 0 : 14 }}>
        {isMajor && <span>{fmtTime(t, fps)}</span>}
      </div>,
    );
  }

  const groupsOf = (c: Clip) => {
    if (!keyable(c)) return [];
    const forced = show !== 'all' && (!selected || selected === c.id);
    if (!forced && !open[c.id]) return [];
    if (show === 'all') return GROUPS;
    if (show === 'keyed') return GROUPS.filter((g) => g.props.some((p) => armed(c, p)));
    return GROUPS.filter((g) => g.k === show);
  };
  const selClip = layers.find((l) => l.clip.id === selected)?.clip;
  // The graph shows the chosen property; when that one is not animated, the first animated one of the layer.
  const chosen = GROUPS.find((g) => g.k === graphGroup)!;
  const gGroup = selClip && !chosen.props.some((p) => armed(selClip, p)) ? (GROUPS.find((g) => g.props.some((p) => armed(selClip, p))) ?? chosen) : chosen;

  return (
    <div className="ae-body">
      <div
        className="ae-scroll"
        ref={scroll}
        onScroll={(e) => setSx(e.currentTarget.scrollLeft)}
        onWheel={(e) => (e.ctrlKey ? (e.preventDefault(), st().setZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15))) : undefined)}
        onPointerDown={(e) => e.target === e.currentTarget && (st().select(null), useTl.getState().setKfSel([]))}
      >
        <div className="ae-inner" style={{ width: width + LEFT }}>
          <div className="ae-row ae-ruler">
            <div className="ae-left">
              <span className="ae-tc">{fmtTime(playhead, fps)}</span>
              <span className="ae-cols">
                <span>#</span>
                <span>Nome da layer</span>
              </span>
            </div>
            <div className="ae-right ruler" onPointerDown={scrub}>
              {ticks}
              {(markIn !== null || markOut !== null) && <div className="ae-work" style={{ left: (markIn ?? 0) * zoom, width: Math.max(0, ((markOut ?? total) - (markIn ?? 0)) * zoom) }} title="Work area (B início, N fim)" />}
            </div>
          </div>

          {layers.map(({ clip: c, track: t, n }) => {
            const groups = groupsOf(c);
            const m = c.mediaId ? media.get(c.mediaId) : undefined;
            const name = c.text ?? m?.name ?? (c.gen ? 'Gerador' : 'Layer');
            const sel = selected === c.id;
            const keysAll = [...new Set(Object.values(c.keyframes ?? {}).flatMap((l) => (l ?? []).filter((k) => l!.length >= 2 || k.t > 0.02).map((k) => k.t)))];
            return (
              <div key={c.id} className={`ae-layer${sel ? ' sel' : ''}`}>
                <div className="ae-row">
                  <div className="ae-left" onPointerDown={() => st().select(c.id)}>
                    <span className="ae-n">{n}</span>
                    <button className={`ae-twirl${groups.length ? ' open' : ''}`} disabled={!keyable(c)} onClick={() => useTl.getState().toggleAeOpen(c.id)} aria-label="Abrir propriedades" aria-expanded={Boolean(groups.length)} title={keyable(c) ? 'Transform' : 'Textos e legendas: anima-os na página Legendas'}>
                      ▸
                    </button>
                    <i className="ae-swatch" style={{ background: roleColor(c, t) }} />
                    <span className="ae-name" title={`${name} · pista ${t.name}`}>
                      {name}
                    </span>
                    {t.kind !== 'audio' ? (
                      <button className={`ae-sw${t.hidden ? ' off' : ''}`} onClick={() => st().toggleTrack(t.id, 'hidden')} title={`${t.hidden ? 'Mostrar' : 'Esconder'} a pista ${t.name}`} aria-label="Ver">
                        <Icon name={t.hidden ? 'eyeOff' : 'eye'} />
                      </button>
                    ) : (
                      <button className={`ae-sw${t.muted ? ' off' : ''}`} onClick={() => st().toggleTrack(t.id, 'muted')} title={`${t.muted ? 'Ligar' : 'Silenciar'} a pista ${t.name}`} aria-label="Som">
                        <Icon name={t.muted ? 'mute' : 'sound'} />
                      </button>
                    )}
                    <button className={`ae-sw${t.locked ? ' on' : ''}`} onClick={() => st().toggleTrack(t.id, 'locked')} title={`${t.locked ? 'Desbloquear' : 'Bloquear'} a pista ${t.name}`} aria-label="Bloquear">
                      <Icon name={t.locked ? 'lock' : 'unlock'} />
                    </button>
                  </div>
                  <div className="ae-right" onPointerDown={scrub}>
                    <div className="ae-bar" style={{ left: c.start * zoom, width: Math.max(6, dur(c) * zoom), ['--c' as string]: roleColor(c, t) }} onPointerDown={(e) => onBar(e, c, t, 'move')} onDoubleClick={() => st().seek(c.start)}>
                      {m?.thumb && t.kind === 'video' && !isText(c) && <div className="strip" style={{ backgroundImage: `url(${m.thumb})` }} />}
                      <span>{name}</span>
                      {!groups.length && keysAll.map((kt) => <i key={kt} className="ae-tick" style={{ left: kt * zoom }} />)}
                      <div className="h l" onPointerDown={(e) => onBar(e, c, t, 'left')} />
                      <div className="h r" onPointerDown={(e) => onBar(e, c, t, 'right')} />
                    </div>
                  </div>
                </div>
                {groups.length > 0 && (
                  <div className="ae-row ae-sub">
                    <div className="ae-left">
                      <span className="ae-group">Transform</span>
                    </div>
                    <div className="ae-right" onPointerDown={scrub} />
                  </div>
                )}
                {groups.map((g) => {
                  const on = g.props.some((p) => armed(c, p));
                  const vals = g.props.map((p) => valueNow(c, p, playhead));
                  const times = on ? [...new Set(g.props.flatMap((p) => (c.keyframes?.[p] ?? []).map((k) => k.t)))].sort((a, b) => a - b) : [];
                  const here = times.find((kt) => Math.abs(c.start + kt - playhead) < 0.5 / fps);
                  return (
                    <div key={g.k} className="ae-row ae-prop">
                      <div className="ae-left">
                        <button className={`ae-watch${on ? ' on' : ''}`} onClick={() => stopwatch(c, g)} title={on ? 'Desligar a animação (fica o valor de agora)' : 'Animar: keyframe na cabeça de leitura'} aria-pressed={on} aria-label={`Animar ${g.label}`}>
                          ⏱
                        </button>
                        <span className="ae-pname">{g.label}</span>
                        <Scrub group={g} clip={c} vals={vals} W={W} H={H} />
                        {on && (
                          <span className="ae-nav">
                            <button onClick={() => { const t0 = [...times].reverse().find((kt) => c.start + kt < playhead - 1e-3); if (t0 !== undefined) st().seek(c.start + t0); }} aria-label="Keyframe anterior" title="Keyframe anterior">
                              ◂
                            </button>
                            <button className={here !== undefined ? 'on' : ''} onClick={() => (here !== undefined ? g.props.forEach((p) => c.keyframes?.[p]?.some((k) => Math.abs(k.t - here) < 0.005) && st().removeKeyframe(c.id, p, here)) : g.props.forEach((p, i) => st().setKeyframe(c.id, p, playhead, vals[i]!)))} aria-label={here !== undefined ? 'Tirar keyframe' : 'Pôr keyframe'} title={here !== undefined ? 'Tirar o keyframe' : 'Pôr keyframe aqui'}>
                              ◆
                            </button>
                            <button onClick={() => { const t1 = times.find((kt) => c.start + kt > playhead + 1e-3); if (t1 !== undefined) st().seek(c.start + t1); }} aria-label="Keyframe seguinte" title="Keyframe seguinte">
                              ▸
                            </button>
                          </span>
                        )}
                        {graph && (
                          <button className={`ae-gpick${graphGroup === g.k ? ' on' : ''}`} onClick={() => (st().select(c.id), setGraphGroup(g.k))} title="Ver no editor de gráficos" aria-label="Ver no gráfico">
                            <Icon name="graph" />
                          </button>
                        )}
                      </div>
                      <div className="ae-right" onPointerDown={scrub}>
                        {times.map((kt) => {
                          const k = c.keyframes?.[g.props[0]!]?.find((x) => Math.abs(x.t - kt) < 0.005) ?? c.keyframes?.[g.props[1]!]?.find((x) => Math.abs(x.t - kt) < 0.005);
                          return (
                            <i
                              key={kt}
                              className={`ae-kf ${easeClass(k?.ease)}${g.props.some((p) => isSel(c, p, kt)) ? ' sel' : ''}`}
                              style={{ left: (c.start + kt) * zoom }}
                              title={`${g.label} · ${fmtTime(c.start + kt, fps)}${k?.ease ? ` · ${k.ease}` : ''} · arrasta para mover, F9 easy ease`}
                              onPointerDown={(e) => onKey(e, c, g, kt)}
                            />
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
          <div className="ae-fill">
            <div className="ae-left" />
            <div className="ae-right" onPointerDown={scrub} />
          </div>
          <div className="playhead ae-ph" style={{ left: LEFT + playhead * zoom }}>
            <span>{fmtTime(playhead, fps)}</span>
          </div>
        </div>
      </div>

      {graph && (
        <div className="ae-graph">
          <div className="ae-gleft">
            <strong>Editor de gráficos</strong>
            <span>{selClip ? `${selClip.text ?? media.get(selClip.mediaId ?? '')?.name ?? 'Layer'} · ${gGroup.label}` : 'Escolhe uma layer'}</span>
            <div className="ae-eases">
              <button className="btn sm" onClick={() => setEase('easy')} title="Easy Ease (F9)">Easy Ease</button>
              <button className="btn sm" onClick={() => setEase('easy_in')} title="Easy Ease In (Shift+F9)">Entrada</button>
              <button className="btn sm" onClick={() => setEase('easy_out')} title="Easy Ease Out (Ctrl+Shift+F9)">Saída</button>
              <button className="btn sm" onClick={() => setEase('linear')} title="Linear">Linear</button>
              <button className="btn sm" onClick={() => setEase('hold')} title="Hold: salta para o valor seguinte">Hold</button>
            </div>
          </div>
          <Graph clip={selClip} group={gGroup} zoom={zoom} left={sx} width={width} />
        </div>
      )}
    </div>
  );
}

/** A property value you drag sideways to change, like After Effects' blue numbers. */
function Scrub({ group, clip, vals, W, H }: { group: Group; clip: Clip; vals: number[]; W: number; H: number }) {
  const down = (e: React.PointerEvent, axis: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const x0 = e.clientX;
    const v0 = [...vals];
    st().startSlide();
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0;
      const fresh = st().project.tracks.flatMap((t) => t.clips).find((x) => x.id === clip.id) ?? clip;
      if (group.k === 'position') {
        const prop = group.props[axis]!;
        setProp(fresh, prop, v0[axis]! + dx / (axis ? H : W) * (ev.shiftKey ? 10 : 1));
      } else setProp(fresh, group.props[0]!, v0[0]! + dx * group.perPx * (ev.shiftKey ? 10 : 1));
    };
    const up = () => (removeEventListener('pointermove', move), removeEventListener('pointerup', up));
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  if (group.k === 'position') {
    const [x, y] = group.fmt(vals, W, H).split(', ');
    return (
      <span className="ae-val">
        <b onPointerDown={(e) => down(e, 0)} title="Arrasta para mudar (Shift = mais rápido)">{x}</b>, <b onPointerDown={(e) => down(e, 1)} title="Arrasta para mudar (Shift = mais rápido)">{y}</b>
      </span>
    );
  }
  return (
    <span className="ae-val">
      <b onPointerDown={(e) => down(e, 0)} title="Arrasta para mudar (Shift = mais rápido)">{group.fmt(vals, W, H)}</b>
    </span>
  );
}

/** Value graph of one property of the chosen layer, aligned with the timeline above. */
function Graph({ clip, group, zoom, left, width }: { clip?: Clip; group: Group; zoom: number; left: number; width: number }) {
  const h = 120;
  if (!clip) return <div className="ae-gplot" />;
  const d = dur(clip);
  const lines = group.props.map((prop) => {
    const pts: [number, number][] = [];
    const n = Math.max(2, Math.ceil(d * zoom / 3));
    for (let i = 0; i <= n; i++) {
      const t = (d * i) / n;
      pts.push([(clip.start + t) * zoom, propAt(clip, prop, t, DEF[prop])]);
    }
    return { prop, pts };
  });
  const all = lines.flatMap((l) => l.pts.map((p) => p[1]));
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  if (hi - lo < 1e-6) (lo -= 0.5, (hi += 0.5));
  const y = (v: number) => 10 + (1 - (v - lo) / (hi - lo)) * (h - 20);
  const COL = ['#ff5d5d', '#5dd35d'];
  return (
    <div className="ae-gplot">
      <svg width={width} height={h} style={{ transform: `translateX(${-left}px)` }} aria-label={`Gráfico de ${group.label}`}>
        {lines.map((l, i) => (
          <g key={l.prop}>
            <polyline points={l.pts.map(([x, v]) => `${x},${y(v)}`).join(' ')} fill="none" stroke={group.props.length > 1 ? COL[i] : '#6ea8ff'} strokeWidth={1.6} />
            {(clip.keyframes?.[l.prop] ?? []).map((k) => (
              <rect key={k.t} x={(clip.start + k.t) * zoom - 3.5} y={y(k.v) - 3.5} width={7} height={7} transform={`rotate(45 ${(clip.start + k.t) * zoom} ${y(k.v)})`} fill="#f1f1f3" />
            ))}
          </g>
        ))}
      </svg>
    </div>
  );
}
