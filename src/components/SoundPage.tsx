// Sound page ("Som", like Resolve's Fairlight): the mixer (a strip per audio track + the master with
// loudness) and the effects rack of the chosen track, plus "Ouvir com efeitos", "Medir loudness" and
// "Gravar voz". Settings: src/lib/audiofx.js (same for preview and export).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useEditor } from '../store';
import { mixer } from '../engine/audiomix';
import { cleanMaster, cleanMix, EQ_DEFAULT, type EqBand, type TrackMix } from '../lib/audiofx.js';
import { importPaths } from '../actions';
import { mediaUrl } from '../lib/project';
import { Icon } from './Icon';
import type { Track } from '../types';

const st = useEditor.getState;
const fmtDb = (v: number) => (v <= -59.5 ? '-∞' : `${v > 0 ? '+' : ''}${v.toFixed(1)}`);

/** Tracks shown on the Sound page: every audio track (footage sound, voice, music, effects). */
function useSoundTracks() {
  const tracks = useEditor((s) => s.project.tracks);
  return useMemo(() => tracks.filter((t) => t.kind === 'audio'), [tracks]);
}
/** The track the rack edits: the track of the selected clip, else the first audio track. */
export function useSoundTrack(): [Track | null, (id: string) => void] {
  const list = useSoundTracks();
  const selected = useEditor((s) => s.selected);
  const [pick, setPick] = useState<string | null>(null);
  const bySel = selected ? list.find((t) => t.clips.some((c) => c.id === selected)) : undefined;
  const t = list.find((x) => x.id === pick) ?? bySel ?? list[0] ?? null;
  return [t, setPick];
}

/** Meter: two bars (L/R) from the live mixer, -60..0 dB, with the peak held for a moment. */
export function Meter({ track, master, horizontal, big }: { track?: string; master?: boolean; horizontal?: boolean; big?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const hold = [-90, -90];
    const tick = () => {
      const [l, r] = master ? (({ l, r }) => [l, r])(mixer.masterLevel()) : mixer.trackLevel(track ?? '');
      const el = ref.current;
      if (el) {
        [l, r].forEach((v, i) => {
          hold[i] = Math.max(v, hold[i]! - 0.6);
          const pct = Math.max(0, Math.min(100, ((hold[i]! + 60) / 60) * 100));
          (el.children[i] as HTMLElement).style.setProperty('--lv', `${pct}%`);
        });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [track, master]);
  return (
    <div className={`snd-meter${horizontal ? ' h' : ''}${big ? ' big' : ''}`} ref={ref} aria-hidden="true">
      <i />
      <i />
    </div>
  );
}

/** Small EQ curve (sum of the 4 bands, log frequency 20 Hz..20 kHz, ±18 dB). */
export function EqCurve({ bands, on, w = 120, h = 44 }: { bands: EqBand[]; on: boolean; w?: number; h?: number }) {
  const pts: string[] = [];
  for (let i = 0; i <= 60; i++) {
    const f = 20 * Math.pow(1000, i / 60);
    let g = 0;
    if (on)
      for (const b of bands) {
        const x = Math.log2(f / b.f);
        if (b.type === 'peaking') g += b.g * Math.exp(-(x * x) * b.q * 1.2);
        else if (b.type === 'lowshelf') g += b.g / (1 + Math.exp(x * 4));
        else g += b.g / (1 + Math.exp(-x * 4));
      }
    pts.push(`${((i / 60) * w).toFixed(1)},${(h / 2 - (g / 18) * (h / 2 - 3)).toFixed(1)}`);
  }
  return (
    <svg className="snd-eq" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <line x1={0} y1={h / 2} x2={w} y2={h / 2} />
      <polyline points={pts.join(' ')} />
    </svg>
  );
}

function Strip({ t, chosen, onPick }: { t: Track; chosen: boolean; onPick: () => void }) {
  const m = cleanMix(t.mix);
  return (
    <div className={`snd-strip${chosen ? ' on' : ''}`} onPointerDown={onPick}>
      <b className="snd-name" title={t.name}>
        {t.name}
      </b>
      <EqCurve bands={m.eq.bands} on={m.eq.on} w={78} h={30} />
      <span className={`snd-tag${m.comp.on ? ' on' : ''}`}>Comp</span>
      <label className="snd-pan" title="Pan">
        <input className="snd-panr" type="range" min={-1} max={1} step={0.05} value={m.pan} onPointerDown={() => st().startSlide()} onChange={(e) => st().setTrackMix(t.id, { pan: Number(e.target.value) })} onDoubleClick={() => st().setTrackMix(t.id, { pan: 0 })} aria-label={`Pan ${t.name}`} />
        <span>{m.pan === 0 ? 'C' : m.pan < 0 ? `L${Math.round(-m.pan * 100)}` : `R${Math.round(m.pan * 100)}`}</span>
      </label>
      <div className="snd-fadrow">
        <input className="snd-fader" type="range" min={-60} max={12} step={0.5} value={m.gain} onPointerDown={() => st().startSlide()} onChange={(e) => st().setTrackMix(t.id, { gain: Number(e.target.value) })} onDoubleClick={() => st().setTrackMix(t.id, { gain: 0 })} aria-label={`Volume ${t.name}`} title="Duplo clique: 0 dB" />
        <Meter track={t.id} />
      </div>
      <span className="snd-db">{fmtDb(m.gain)} dB</span>
      <div className="snd-ms">
        <button className={t.muted ? 'on mute' : ''} onClick={() => st().toggleTrack(t.id, 'muted')} title="Mute" aria-pressed={Boolean(t.muted)}>
          M
        </button>
        <button className={m.solo ? 'on solo' : ''} onClick={() => st().setTrackMix(t.id, { solo: !m.solo })} title="Solo" aria-pressed={m.solo}>
          S
        </button>
      </div>
    </div>
  );
}

function MasterStrip() {
  const master = useEditor((s) => s.project.master);
  const audio = useEditor((s) => s.project.audio);
  const ms = cleanMaster(master);
  const [lufs, setLufs] = useState<number | null>(null);
  const [measured, setMeasured] = useState<{ lufs: number | null; truePeak: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const id = setInterval(() => setLufs(mixer.masterLevel().lufs), 400);
    return () => clearInterval(id);
  }, []);
  const measure = async () => {
    setBusy(true);
    try {
      setMeasured(await window.ec.soundMeasure(st().project));
    } catch (e) {
      st().setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="snd-strip snd-master">
      <b className="snd-name">MASTER</b>
      <div className="snd-lufs" title="Medido no mix exportado (botão Medir); ao vivo é aproximado">
        <strong>{measured?.lufs != null ? measured.lufs.toFixed(1) : lufs != null ? `~${lufs.toFixed(0)}` : '—'}</strong> <span>LUFS</span>
        <em>{measured?.truePeak != null ? `${measured.truePeak.toFixed(1)} dBTP` : `alvo -14`}</em>
      </div>
      <div className="snd-fadrow">
        <input className="snd-fader" type="range" min={-24} max={12} step={0.5} value={ms.gain} onPointerDown={() => st().startSlide()} onChange={(e) => st().setMaster({ gain: Number(e.target.value) })} onDoubleClick={() => st().setMaster({ gain: 0 })} aria-label="Volume master" />
        <Meter master />
      </div>
      <span className="snd-db">{fmtDb(ms.gain)} dB</span>
      <label className="sh-check" title="Normaliza o mix a -14 LUFS (Instagram, TikTok, YouTube)">
        <input type="checkbox" checked={Boolean(audio?.normalize)} onChange={(e) => st().setAudio({ normalize: e.target.checked })} /> -14 LUFS
      </label>
      <label className="sh-check" title="Limitador no fim do mix: nada passa do teto">
        <input type="checkbox" checked={ms.limiter} onChange={(e) => st().setMaster({ limiter: e.target.checked })} /> Limiter {ms.ceiling} dB
      </label>
      <button className="btn sm" disabled={busy} onClick={() => void measure()} title="Mede o loudness do mix inteiro, exatamente como sai no export">
        {busy ? 'A medir…' : 'Medir'}
      </button>
    </div>
  );
}

export function MixerPanel() {
  const list = useSoundTracks();
  const [t, pick] = useSoundTrack();
  return (
    <div className="snd-mixer">
      {list.map((x) => (
        <Strip key={x.id} t={x} chosen={t?.id === x.id} onPick={() => pick(x.id)} />
      ))}
      {!list.length && <p className="panel-sub">Ainda não há pistas de áudio. Põe vídeo ou música na timeline.</p>}
      <MasterStrip />
    </div>
  );
}

export function Num({ label, value, min, max, step, unit, onChange }: { label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (v: number) => void }) {
  return (
    <label className="cm-slider">
      <span>{label}</span>
      <input className="range" type="range" min={min} max={max} step={step} value={value} aria-label={label} onPointerDown={() => st().startSlide()} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="cm-val">
        {value}
        {unit ?? ''}
      </span>
    </label>
  );
}

function Fx({ id, label, on, onToggle, children }: { id: string; label: string; on: boolean; onToggle: (v: boolean) => void; children?: React.ReactNode }) {
  return (
    <section className={`snd-fx${on ? ' on' : ''}`} aria-label={label}>
      <label className="snd-fxhead">
        <input type="checkbox" checked={on} onChange={(e) => onToggle(e.target.checked)} data-fx={id} /> {label}
      </label>
      {on && children}
    </section>
  );
}

/** Effects rack of one track + the page's tools (listen with effects, record voice). */
export function SoundFxPanel() {
  const list = useSoundTracks();
  const [t, pick] = useSoundTrack();
  const audio = useEditor((s) => s.project.audio);
  const [busy, setBusy] = useState<string | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const rec = useRef<{ r: MediaRecorder; chunks: Blob[]; at: number } | null>(null);
  const [recording, setRecording] = useState(false);
  useEffect(() => () => player.current?.pause(), []);
  if (!t) return <p className="panel-sub snd-empty">Sem pistas de áudio.</p>;
  const m = cleanMix(t.mix);
  const set = (patch: Partial<TrackMix>) => st().setTrackMix(t.id, patch);
  const band = (i: number, b: Partial<EqBand>) => set({ eq: { ...m.eq, bands: m.eq.bands.map((x, k) => (k === i ? { ...x, ...b } : x)) } });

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
  const record = async () => {
    if (recording && rec.current) {
      rec.current.r.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const r = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 192000 });
      const chunks: Blob[] = [];
      const at = st().playhead;
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((x) => x.stop());
        setRecording(false);
        try {
          const file = await window.ec.soundRecord(new Uint8Array(await new Blob(chunks, { type: 'audio/webm' }).arrayBuffer()));
          const imp = await importPaths([file]);
          const media = imp.media[0];
          if (!media) throw new Error('Não consegui importar a gravação');
          const track = st().project.tracks.find((x) => x.kind === 'audio' && x.name === 'Gravação')?.id ?? st().addTrack('audio', 'Gravação');
          st().select(st().addClip(media.id, { trackId: track, start: at }));
          st().setStatus(`Gravação na pista Gravação: ${media.duration.toFixed(1)} s`);
        } catch (e) {
          st().setStatus((e as Error).message);
        }
      };
      rec.current = { r, chunks, at };
      r.start(250);
      setRecording(true);
      st().setPlaying(true);
    } catch (e) {
      st().setStatus(`Microfone: ${(e as Error).message}`);
    }
  };

  return (
    <div className="panel-body snd-rack">
      <div className="snd-tools">
        <button className={`btn${recording ? ' rec' : ''}`} onClick={() => void record()} title="Grava do microfone para a pista Gravação, a partir da cabeça de leitura (a timeline toca para ouvires)">
          <i className="snd-dot" /> {recording ? 'Parar gravação' : 'Gravar voz'}
        </button>
        <button className="btn" disabled={busy !== null} onClick={() => void listen()} title="8 s a partir da cabeça de leitura com todos os efeitos, exatamente como no export">
          <Icon name="play" /> {busy ? 'A preparar…' : 'Ouvir com efeitos'}
        </button>
      </div>
      <label className="vg-field">
        <span>Pista</span>
        <select className="input" value={t.id} onChange={(e) => pick(e.target.value)} aria-label="Pista">
          {list.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
      <Fx id="voice" label="Isolar voz (corta graves e agudos fora da voz + limpeza)" on={m.voice.on} onToggle={(on) => set({ voice: { on } })} />
      <Fx id="denoise" label="Redução de ruído" on={m.denoise.on} onToggle={(on) => set({ denoise: { ...m.denoise, on } })}>
        <Num label="Quantidade" value={m.denoise.amount} min={0} max={1} step={0.05} onChange={(amount) => set({ denoise: { ...m.denoise, amount } })} />
      </Fx>
      <Fx id="deess" label="De-esser (sibilantes)" on={m.deess.on} onToggle={(on) => set({ deess: { ...m.deess, on } })}>
        <Num label="Quantidade" value={m.deess.amount} min={0} max={1} step={0.05} onChange={(amount) => set({ deess: { ...m.deess, amount } })} />
      </Fx>
      <Fx id="eq" label="EQ de 4 bandas" on={m.eq.on} onToggle={(on) => set({ eq: { ...m.eq, on } })}>
        <EqCurve bands={m.eq.bands} on w={300} h={70} />
        {m.eq.bands.map((b, i) => (
          <div key={i} className="snd-band">
            <b>{['Graves', 'Médios', 'Agudos', 'Brilho'][i]}</b>
            <Num label="Hz" value={b.f} min={20} max={20000} step={b.f < 1000 ? 10 : 100} onChange={(f) => band(i, { f })} />
            <Num label="dB" value={b.g} min={-18} max={18} step={0.5} onChange={(g) => band(i, { g })} />
            {b.type === 'peaking' && <Num label="Q" value={b.q} min={0.2} max={10} step={0.1} onChange={(q) => band(i, { q })} />}
          </div>
        ))}
        <button className="btn sm" onClick={() => set({ eq: { on: true, bands: EQ_DEFAULT } })}>
          Repor EQ
        </button>
      </Fx>
      <Fx id="hp" label="Corta-graves (high-pass)" on={m.hp > 0} onToggle={(v) => set({ hp: v ? 80 : 0 })}>
        <Num label="Hz" value={m.hp} min={20} max={400} step={5} onChange={(hp) => set({ hp })} />
      </Fx>
      <Fx id="comp" label="Compressor" on={m.comp.on} onToggle={(on) => set({ comp: { ...m.comp, on } })}>
        <Num label="Limiar" value={m.comp.threshold} min={-60} max={0} step={1} unit=" dB" onChange={(threshold) => set({ comp: { ...m.comp, threshold } })} />
        <Num label="Rácio" value={m.comp.ratio} min={1} max={20} step={0.5} unit=":1" onChange={(ratio) => set({ comp: { ...m.comp, ratio } })} />
        <Num label="Ataque" value={m.comp.attack} min={0.1} max={200} step={0.5} unit=" ms" onChange={(attack) => set({ comp: { ...m.comp, attack } })} />
        <Num label="Release" value={m.comp.release} min={10} max={2000} step={10} unit=" ms" onChange={(release) => set({ comp: { ...m.comp, release } })} />
        <Num label="Ganho" value={m.comp.makeup} min={0} max={24} step={0.5} unit=" dB" onChange={(makeup) => set({ comp: { ...m.comp, makeup } })} />
      </Fx>
      <Fx id="gate" label="Gate (silencia o ruído entre frases)" on={m.gate.on} onToggle={(on) => set({ gate: { ...m.gate, on } })}>
        <Num label="Limiar" value={m.gate.threshold} min={-80} max={-10} step={1} unit=" dB" onChange={(threshold) => set({ gate: { ...m.gate, threshold } })} />
      </Fx>
      <Fx id="reverb" label="Reverb" on={m.reverb.on} onToggle={(on) => set({ reverb: { ...m.reverb, on } })}>
        <Num label="Mistura" value={m.reverb.mix} min={0} max={1} step={0.05} onChange={(mix) => set({ reverb: { ...m.reverb, mix } })} />
        <Num label="Sala" value={m.reverb.size} min={0} max={1} step={0.05} onChange={(size) => set({ reverb: { ...m.reverb, size } })} />
      </Fx>
      <section className="snd-fx on">
        <p className="snd-fxhead">Projeto</p>
        <label className="sh-check">
          <input type="checkbox" checked={Boolean(audio?.duck)} onChange={(e) => st().setAudio({ duck: e.target.checked })} /> Ducking: baixar a música quando há voz
        </label>
        <label className="sh-check">
          <input type="checkbox" checked={Boolean(audio?.normalize)} onChange={(e) => st().setAudio({ normalize: e.target.checked })} /> Normalizar a -14 LUFS
        </label>
      </section>
      <p className="panel-sub">Redução de ruído, de-esser e gate ouvem-se em “Ouvir com efeitos” e no export; o resto também ao vivo.</p>
    </div>
  );
}
