// Sound page laid out like the approved mock (docs/design/som-cut-mock.png, top half), Resolve's
// Fairlight: a header with timecode, transport, "Gravar voz", master volume and meter; on the left an
// audio-only timeline (coloured waveforms, gain line with points, fades); on the right the effects row
// of the chosen track, the mixer as rows (EQ, compressor, pan, fader, meter, M S) and the MASTER with
// loudness. Settings: src/lib/audiofx.js (preview and export are the same).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useEditor } from '../store';
import { dur, fmtTime, projectDuration } from '../lib/project';
import { cleanMaster, cleanMix, EQ_DEFAULT, type TrackMix } from '../lib/audiofx.js';
import { mixer } from '../engine/audiomix';
import { importPaths } from '../actions';
import { mediaUrl } from '../lib/project';
import { Wave } from './Wave';
import { GainLine } from './Timeline';
import { Viewer } from './Viewer';
import { EqCurve, Meter, Num } from './SoundPage';
import { Icon } from './Icon';
import type { Track } from '../types';

const st = useEditor.getState;
const fmtDb = (v: number) => (v <= -59.5 ? '-∞' : `${v > 0 ? '+' : ''}${v.toFixed(1)}`);
const HEAD = 236;

/** Colour of a track by what it holds: voice blue, AI voice light blue, music green, effects coral. */
function roleColor(t: Track, all: Track[]) {
  if (/sfx|efeit|som\b/i.test(t.name)) return '#f2785c';
  if (/m[uú]sica|music/i.test(t.name)) return '#2fcb8a';
  if (/voz ia/i.test(t.name)) return '#7fb2ff';
  if (t.of || /voz|grava/i.test(t.name)) return '#3d86f7';
  return all.filter((x) => x.kind === 'audio' && !x.of)[0] === t ? '#2fcb8a' : '#f2785c';
}

/** Compressor transfer curve (input -> output, -60..0 dB). */
function CompCurve({ m, w = 64, h = 44 }: { m: TrackMix; w?: number; h?: number }) {
  const pts: string[] = [];
  for (let i = 0; i <= 30; i++) {
    const inDb = -60 + (i / 30) * 60;
    const out = m.comp.on && inDb > m.comp.threshold ? m.comp.threshold + (inDb - m.comp.threshold) / m.comp.ratio : inDb;
    pts.push(`${((i / 30) * w).toFixed(1)},${(h - ((out + 60) / 60) * h).toFixed(1)}`);
  }
  return (
    <svg className="sf-comp" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline points={pts.join(' ')} />
    </svg>
  );
}

/** Round pan knob: drag up/down or sideways, double-click centres. */
function Knob({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const a = value * 135;
  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    const x0 = e.clientX;
    const y0 = e.clientY;
    const v0 = value;
    st().startSlide();
    const move = (ev: PointerEvent) => onChange(Math.round(Math.max(-1, Math.min(1, v0 + ((ev.clientX - x0) - (ev.clientY - y0)) / 120)) * 20) / 20);
    const up = () => (removeEventListener('pointermove', move), removeEventListener('pointerup', up));
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  return (
    <div className="sf-knob" onPointerDown={down} onDoubleClick={() => onChange(0)} title="Pan: arrasta; duplo clique centra" role="slider" aria-valuemin={-1} aria-valuemax={1} aria-valuenow={value} aria-label="Pan">
      <i style={{ transform: `rotate(${a}deg)` }} />
      <span>{value === 0 ? 'C' : value < 0 ? `L${Math.round(-value * 100)}` : `R${Math.round(value * 100)}`}</span>
    </div>
  );
}

/** Microphone recording to the "Gravação" track from the playhead (the timeline plays meanwhile). */
function useRecorder(armed: string | null) {
  const [on, setOn] = useState(false);
  const rec = useRef<MediaRecorder | null>(null);
  const toggle = async () => {
    if (rec.current) return rec.current.stop();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const r = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 192000 });
      const chunks: Blob[] = [];
      const at = st().playhead;
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((x) => x.stop());
        rec.current = null;
        setOn(false);
        st().setPlaying(false);
        try {
          const file = await window.ec.soundRecord(new Uint8Array(await new Blob(chunks, { type: 'audio/webm' }).arrayBuffer()));
          const media = (await importPaths([file])).media[0];
          if (!media) throw new Error('Não consegui importar a gravação');
          // The armed track (R) gets the take; otherwise a "Gravação" track.
          const track = (armed && st().project.tracks.some((x) => x.id === armed) ? armed : null) ?? st().project.tracks.find((x) => x.kind === 'audio' && x.name === 'Gravação')?.id ?? st().addTrack('audio', 'Gravação');
          st().select(st().addClip(media.id, { trackId: track, start: at }));
          st().setStatus(`Gravação: ${media.duration.toFixed(1)} s na pista Gravação`);
        } catch (e) {
          st().setStatus((e as Error).message);
        }
      };
      rec.current = r;
      r.start(250);
      setOn(true);
      st().setPlaying(true);
    } catch (e) {
      st().setStatus(`Microfone: ${(e as Error).message}`);
    }
  };
  return [on, toggle] as const;
}

function Header({ armed }: { armed: string | null }) {
  const playing = useEditor((s) => s.playing);
  const playhead = useEditor((s) => s.playhead);
  const project = useEditor((s) => s.project);
  const ms = cleanMaster(project.master);
  const [rec, toggleRec] = useRecorder(armed);
  const fps = project.canvas.fps || 30;
  return (
    <header className="sf-head">
      <div className="sf-monitor" title="Monitor">
        <Viewer bare />
      </div>
      <strong className="sf-title">Som</strong>
      <span className="sf-tc">{fmtTime(playhead, fps)}</span>
      <div className="sf-transport">
        <button onClick={() => st().seek(0)} aria-label="Início" title="Início">
          <Icon name="start" />
        </button>
        <button onClick={() => st().seek(Math.max(0, st().playhead - 5))} aria-label="Recuar 5 s" title="Recuar 5 s">
          <Icon name="undo" />
        </button>
        <button onClick={() => (st().setPlaying(false), st().seek(0))} aria-label="Parar" title="Parar">
          <Icon name="stop" />
        </button>
        <button className="play" onClick={() => st().setPlaying(!playing)} aria-label={playing ? 'Pausa' : 'Reproduzir'} title="Reproduzir / pausa (Espaço)">
          <Icon name={playing ? 'pause' : 'play'} />
        </button>
        <button onClick={() => st().seek(st().playhead + 5)} aria-label="Avançar 5 s" title="Avançar 5 s">
          <Icon name="redo" />
        </button>
      </div>
      <button className={`btn sf-rec${rec ? ' on' : ''}`} onClick={() => void toggleRec()} title="Grava do microfone para a pista Gravação, a partir da cabeça de leitura">
        <i /> {rec ? 'Parar gravação' : 'Gravar voz'}
      </button>
      <div className="sf-mvol">
        <Icon name="sound" />
        <input className="snd-panr" type="range" min={-24} max={12} step={0.5} value={ms.gain} onPointerDown={() => st().startSlide()} onChange={(e) => st().setMaster({ gain: Number(e.target.value) })} onDoubleClick={() => st().setMaster({ gain: 0 })} aria-label="Volume master" />
        <span>{fmtDb(ms.gain)} dB</span>
      </div>
      <Meter master horizontal />
    </header>
  );
}

/** Audio-only timeline: headers (M S R, volume) and lanes with coloured waveforms and gain lines. */
function AudioLanes({ tracks, chosen, onPick, armed, onArm }: { tracks: Track[]; chosen: string | null; onPick: (id: string) => void; armed: string | null; onArm: (id: string) => void }) {
  const project = useEditor((s) => s.project);
  const zoom = useEditor((s) => s.zoom);
  const playhead = useEditor((s) => s.playhead);
  const selected = useEditor((s) => s.selected);
  const tool = useEditor((s) => s.tool);
  const scroll = useRef<HTMLDivElement>(null);
  const media = useMemo(() => new Map(project.media.map((m) => [m.id, m])), [project.media]);
  const total = projectDuration(project);
  const width = Math.max((total + 10) * zoom, 1200);
  const fps = project.canvas.fps || 30;
  const step = zoom > 160 ? 0.5 : zoom > 60 ? 1 : zoom > 25 ? 2 : zoom > 12 ? 5 : 10;
  const ticks = [];
  for (let t = 0; t * zoom < width; t += step) {
    const major = Math.abs(t / (step * 5) - Math.round(t / (step * 5))) < 1e-6;
    ticks.push(
      <div key={t} className={`tick${major ? ' major' : ''}`} style={{ left: t * zoom, top: major ? 0 : 14 }}>
        {major && <span>{fmtTime(t, fps)}</span>}
      </div>,
    );
  }
  const timeAt = (x: number) => Math.max(0, (x - scroll.current!.getBoundingClientRect().left + scroll.current!.scrollLeft) / zoom);
  const scrub = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    st().seek(timeAt(e.clientX));
    const move = (ev: PointerEvent) => st().seek(timeAt(ev.clientX));
    const up = () => (removeEventListener('pointermove', move), removeEventListener('pointerup', up));
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  const TOOLS: [string, string, () => void, boolean][] = [
    ['cursor', 'Seleção', () => st().setTool('select'), tool === 'select'],
    ['blade', 'Cortar (clique)', () => st().setTool('blade'), tool === 'blade'],
    ['split', 'Cortar na cabeça de leitura', () => void st().splitAt(st().playhead, st().selected), false],
    ['graph', 'Linha de volume: clica na linha branca de um clip', () => {}, true],
    ['link', 'Imagem e som ligados', () => st().setLinked(!st().linked), st().linked],
  ];
  return (
    <div className="sf-lanes">
      <div className="sf-tools">
        {TOOLS.map(([icon, label, fn, on]) => (
          <button key={label} className={`btn icon${on ? ' on' : ''}`} onClick={fn} title={label} aria-label={label}>
            <Icon name={icon} />
          </button>
        ))}
      </div>
      <div className="sf-scroll" ref={scroll} onWheel={(e) => (e.ctrlKey ? (e.preventDefault(), st().setZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15))) : undefined)}>
        <div className="sf-inner" style={{ width: width + HEAD }}>
          <div className="sf-row sf-ruler">
            <div className="sf-thead" />
            <div className="ruler sf-rlane" onPointerDown={scrub}>
              {ticks}
            </div>
          </div>
          {tracks.map((t, i) => {
            const m = cleanMix(t.mix);
            const col = roleColor(t, tracks);
            return (
              <div key={t.id} className={`sf-row sf-track${chosen === t.id ? ' on' : ''}`} style={{ ['--c' as string]: col }}>
                <div className="sf-thead" onPointerDown={() => onPick(t.id)}>
                  <div className="sf-tname">
                    <b>A{i + 1}</b> <span title={t.name}>{t.name}</span>
                  </div>
                  <div className="sf-msr">
                    <button className={t.muted ? 'on mute' : ''} onClick={() => st().toggleTrack(t.id, 'muted')} title="Mute">
                      M
                    </button>
                    <button className={m.solo ? 'on solo' : ''} onClick={() => st().setTrackMix(t.id, { solo: !m.solo })} title="Solo">
                      S
                    </button>
                    <button className={armed === t.id ? 'on rec' : ''} onClick={() => onArm(t.id)} title="Armar para gravar (Gravar voz vai para esta pista)">
                      R
                    </button>
                  </div>
                  <div className="sf-vol">
                    <input className="snd-panr" type="range" min={-60} max={12} step={0.5} value={m.gain} onPointerDown={() => st().startSlide()} onChange={(e) => st().setTrackMix(t.id, { gain: Number(e.target.value) })} onDoubleClick={() => st().setTrackMix(t.id, { gain: 0 })} aria-label={`Volume ${t.name}`} />
                    <span>{fmtDb(m.gain)} dB</span>
                  </div>
                </div>
                <div className="sf-lane" onPointerDown={(e) => (e.target === e.currentTarget ? (onPick(t.id), scrub(e)) : undefined)}>
                  {t.clips.map((c) => {
                    const md = c.mediaId ? media.get(c.mediaId) : undefined;
                    const w = Math.max(6, dur(c) * zoom);
                    return (
                      <div
                        key={c.id}
                        className={`sf-clip${selected === c.id ? ' sel' : ''}`}
                        style={{ left: c.start * zoom, width: w }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onPick(t.id);
                          st().select(c.id);
                          if (st().tool === 'blade') st().splitAt(timeAt(e.clientX), c.id);
                        }}
                        title={md?.name}
                      >
                        {md?.peaks && <Wave peaks={md.peaks} clip={c} width={w} height={52} color={col} />}
                        {c.transitionIn && <i className="sf-fade in" style={{ width: Math.min(w, c.transitionIn.d * zoom) }} />}
                        {c.transitionOut && <i className="sf-fade out" style={{ width: Math.min(w, c.transitionOut.d * zoom) }} />}
                        <GainLine clip={c} w={w} h={52} zoom={zoom} />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          <div className="playhead sf-ph" style={{ left: HEAD + playhead * zoom }} />
        </div>
      </div>
    </div>
  );
}

const FX_ROW: { id: keyof TrackMix | 'hp' | 'duck' | 'norm'; label: string }[] = [
  { id: 'voice', label: 'Isolar voz' },
  { id: 'denoise', label: 'Redução de ruído' },
  { id: 'deess', label: 'De-esser' },
  { id: 'eq', label: 'EQ' },
  { id: 'comp', label: 'Compressor' },
  { id: 'gate', label: 'Gate' },
  { id: 'reverb', label: 'Reverb' },
  { id: 'duck', label: 'Ducking' },
  { id: 'norm', label: 'Normalizar -14 LUFS' },
];

function MixerTable({ tracks, chosen, onPick }: { tracks: Track[]; chosen: Track | null; onPick: (id: string) => void }) {
  const audio = useEditor((s) => s.project.audio);
  const master = useEditor((s) => s.project.master);
  const [open, setOpen] = useState(false);
  const [lufs, setLufs] = useState<number | null>(null);
  const [measured, setMeasured] = useState<{ lufs: number | null; truePeak: number | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const id = setInterval(() => setLufs(mixer.masterLevel().lufs), 400);
    return () => (clearInterval(id), player.current?.pause());
  }, []);
  const m = chosen ? cleanMix(chosen.mix) : null;
  const set = (patch: Partial<TrackMix>) => chosen && st().setTrackMix(chosen.id, patch);
  const isOn = (id: string) => (id === 'duck' ? Boolean(audio?.duck) : id === 'norm' ? Boolean(audio?.normalize) : Boolean(m && (m as unknown as Record<string, { on?: boolean }>)[id]?.on));
  const toggle = (id: string) => {
    if (id === 'duck') return st().setAudio({ duck: !audio?.duck });
    if (id === 'norm') return st().setAudio({ normalize: !audio?.normalize });
    if (!m) return;
    const cur = (m as unknown as Record<string, Record<string, unknown>>)[id]!;
    set({ [id]: { ...cur, on: !cur.on } } as Partial<TrackMix>);
  };
  const measure = async () => {
    setBusy('medir');
    try {
      setMeasured(await window.ec.soundMeasure(st().project));
    } catch (e) {
      st().setStatus((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const listen = async () => {
    setBusy('ouvir');
    try {
      const f = await window.ec.soundPreview(st().project, st().playhead, 8);
      player.current?.pause();
      player.current = new Audio(mediaUrl(f));
      await player.current.play();
    } catch (e) {
      st().setStatus((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const ms = cleanMaster(master);
  return (
    <div className="sf-mix">
      <div className="sf-fxrow" role="group" aria-label={`Efeitos ${chosen?.name ?? ''}`}>
        {FX_ROW.map((f) => (
          <button key={f.id} className={`sf-fx${isOn(f.id) ? ' on' : ''}`} onClick={() => toggle(f.id)} title={f.id === 'duck' || f.id === 'norm' ? 'Projeto inteiro' : `Pista ${chosen?.name ?? ''}`}>
            {f.label}
          </button>
        ))}
      </div>
      <div className="sf-body">
        <div className="sf-table">
          <div className="sf-trow sf-th">
            <span>Faixa</span>
            <span>EQ (4 bandas)</span>
            <span>Compressor</span>
            <span>Pan</span>
            <span>Fader</span>
            <span>Medidor</span>
            <span />
          </div>
          {tracks.map((t, i) => {
            const tm = cleanMix(t.mix);
            return (
              <div key={t.id} className={`sf-trow${chosen?.id === t.id ? ' on' : ''}`} onPointerDown={() => onPick(t.id)}>
                <span className="sf-tn">
                  <b>A{i + 1}</b> {t.name}
                </span>
                <EqCurve bands={tm.eq.bands} on={tm.eq.on} w={96} h={44} />
                <CompCurve m={tm} />
                <Knob value={tm.pan} onChange={(pan) => st().setTrackMix(t.id, { pan })} />
                <div className="sf-fader">
                  <input className="snd-fader" type="range" min={-60} max={12} step={0.5} value={tm.gain} onPointerDown={() => st().startSlide()} onChange={(e) => st().setTrackMix(t.id, { gain: Number(e.target.value) })} onDoubleClick={() => st().setTrackMix(t.id, { gain: 0 })} aria-label={`Fader ${t.name}`} />
                  <span>{fmtDb(tm.gain)}</span>
                </div>
                <Meter track={t.id} />
                <span className="snd-ms">
                  <button className={t.muted ? 'on mute' : ''} onClick={() => st().toggleTrack(t.id, 'muted')}>
                    M
                  </button>
                  <button className={tm.solo ? 'on solo' : ''} onClick={() => st().setTrackMix(t.id, { solo: !tm.solo })}>
                    S
                  </button>
                </span>
              </div>
            );
          })}
          {!tracks.length && <p className="panel-sub">Ainda não há pistas de áudio.</p>}
          <div className="sf-actions">
            <button className="btn sm" disabled={busy !== null} onClick={() => void listen()} title="8 s a partir da cabeça de leitura com todos os efeitos, como no export">
              <Icon name="play" /> {busy === 'ouvir' ? 'A preparar…' : 'Ouvir com efeitos'}
            </button>
            <button className={`btn sm${open ? ' on' : ''}`} disabled={!chosen} onClick={() => setOpen(!open)} title="Ajustes dos efeitos da pista escolhida">
              Ajustes {chosen ? `· ${chosen.name}` : ''}
            </button>
          </div>
          {open && m && chosen && (
            <div className="sf-adjust">
              {m.eq.on && (
                <>
                  {m.eq.bands.map((b, k) => (
                    <Num key={k} label={`EQ ${['Graves', 'Médios', 'Agudos', 'Brilho'][k]} dB`} value={b.g} min={-18} max={18} step={0.5} onChange={(g) => set({ eq: { ...m.eq, bands: m.eq.bands.map((x, j) => (j === k ? { ...x, g } : x)) } })} />
                  ))}
                  <button className="btn sm" onClick={() => set({ eq: { on: true, bands: EQ_DEFAULT } })}>
                    Repor EQ
                  </button>
                </>
              )}
              {m.comp.on && (
                <>
                  <Num label="Comp. limiar" value={m.comp.threshold} min={-60} max={0} step={1} unit=" dB" onChange={(threshold) => set({ comp: { ...m.comp, threshold } })} />
                  <Num label="Comp. rácio" value={m.comp.ratio} min={1} max={20} step={0.5} unit=":1" onChange={(ratio) => set({ comp: { ...m.comp, ratio } })} />
                  <Num label="Comp. ganho" value={m.comp.makeup} min={0} max={24} step={0.5} unit=" dB" onChange={(makeup) => set({ comp: { ...m.comp, makeup } })} />
                </>
              )}
              {m.denoise.on && <Num label="Ruído: quantidade" value={m.denoise.amount} min={0} max={1} step={0.05} onChange={(amount) => set({ denoise: { ...m.denoise, amount } })} />}
              {m.deess.on && <Num label="De-esser" value={m.deess.amount} min={0} max={1} step={0.05} onChange={(amount) => set({ deess: { ...m.deess, amount } })} />}
              {m.gate.on && <Num label="Gate limiar" value={m.gate.threshold} min={-80} max={-10} step={1} unit=" dB" onChange={(threshold) => set({ gate: { ...m.gate, threshold } })} />}
              {m.reverb.on && (
                <>
                  <Num label="Reverb mistura" value={m.reverb.mix} min={0} max={1} step={0.05} onChange={(mix) => set({ reverb: { ...m.reverb, mix } })} />
                  <Num label="Reverb sala" value={m.reverb.size} min={0} max={1} step={0.05} onChange={(size) => set({ reverb: { ...m.reverb, size } })} />
                </>
              )}
              <Num label="Corta-graves Hz (0 = desligado)" value={m.hp} min={0} max={400} step={5} onChange={(hp) => set({ hp })} />
              {!m.eq.on && !m.comp.on && !m.denoise.on && !m.deess.on && !m.gate.on && !m.reverb.on && <p className="panel-sub">Liga um efeito na fila de cima para ver os ajustes.</p>}
            </div>
          )}
        </div>
        <div className="sf-master">
          <b>MASTER</b>
          <div className="sf-lufs" title="Medir: loudness real do mix exportado; ao vivo é aproximado">
            <strong>{measured?.lufs != null ? measured.lufs.toFixed(1) : lufs != null ? `~${lufs.toFixed(0)}` : '-14.0'}</strong> <span>LUFS</span>
          </div>
          <div className="sf-tp">
            <strong>{measured?.truePeak != null ? measured.truePeak.toFixed(1) : ms.ceiling.toFixed(1)}</strong> <span>dBTP</span>
          </div>
          <div className="sf-bigmeter">
            <div className="sf-scale">
              {[0, -3, -6, -9, -12, -15, -18, -24, -30, -40].map((d) => (
                <span key={d} style={{ top: `${(-d / 60) * 100}%` }}>
                  {d}
                </span>
              ))}
            </div>
            <Meter master big />
          </div>
          <button className="btn sm" disabled={busy !== null} onClick={() => void measure()}>
            {busy === 'medir' ? 'A medir…' : 'Medir'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function SoundFull() {
  const tracks = useEditor((s) => s.project.tracks);
  const audioTracks = useMemo(() => tracks.filter((t) => t.kind === 'audio'), [tracks]);
  const selected = useEditor((s) => s.selected);
  const [pick, setPick] = useState<string | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  const bySel = selected ? audioTracks.find((t) => t.clips.some((c) => c.id === selected)) : undefined;
  const chosen = audioTracks.find((t) => t.id === pick) ?? bySel ?? audioTracks[0] ?? null;
  return (
    <section className="sf" aria-label="Som">
      <Header armed={armed} />
      <div className="sf-main">
        <AudioLanes tracks={audioTracks} chosen={chosen?.id ?? null} onPick={setPick} armed={armed} onArm={(id) => setArmed(armed === id ? null : id)} />
        <MixerTable tracks={audioTracks} chosen={chosen} onPick={setPick} />
      </div>
    </section>
  );
}
