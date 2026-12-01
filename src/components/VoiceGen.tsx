// "Gerador de voz": write a text, pick a voice, hear it, put it on the timeline (track "Voz IA") at
// the playhead, with captions if wanted. Free voices from Edge (PT-PT Duarte / Raquel, PT-BR, English,
// Spanish); ElevenLabs voices when its key is set. Engine: electron/tts.cjs.
import { useEffect, useRef, useState } from 'react';
import { generateVoice } from '../actions';
import { mediaUrl } from '../lib/project';
import { Icon } from './Icon';
import type { VoiceRequest } from '../types';

type Engine = NonNullable<VoiceRequest['engine']>;
const PREFS = 'cinemex.voice.v1';

function loadPrefs(): { engine: Engine; voice: string; rate: number; pitch: number; captions: boolean } {
  const d = { engine: 'edge' as Engine, voice: 'pt-PT-DuarteNeural', rate: 0, pitch: 0, captions: true };
  try {
    return { ...d, ...JSON.parse(localStorage.getItem(PREFS) ?? '{}') };
  } catch {
    return d;
  }
}

export function VoiceGenPanel() {
  const [prefs, setPrefs] = useState(loadPrefs);
  const [text, setText] = useState('');
  const [voices, setVoices] = useState<{ edge: { id: string; name: string }[]; elevenlabs: { id: string; name: string }[]; piper?: { id: string; name: string }[] }>({ edge: [], elevenlabs: [], piper: [] });
  const [busy, setBusy] = useState<'ouvir' | 'pôr' | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    void window.ec
      .ttsVoices()
      .then(setVoices)
      .catch(() => setVoices({ edge: [{ id: 'pt-PT-DuarteNeural', name: 'Duarte (PT-PT, homem)' }], elevenlabs: [] }));
    return () => audio.current?.pause();
  }, []);
  const set = (p: Partial<typeof prefs>) => {
    const next = { ...prefs, ...p };
    setPrefs(next);
    try {
      localStorage.setItem(PREFS, JSON.stringify(next));
    } catch {
      /* no storage */
    }
  };
  const list = prefs.engine === 'edge' ? voices.edge : prefs.engine === 'piper' ? (voices.piper ?? []) : voices.elevenlabs;
  const req = (): VoiceRequest => ({ engine: prefs.engine, text, voice: prefs.voice, rate: prefs.rate, pitch: prefs.pitch });

  const listen = async () => {
    setBusy('ouvir');
    setNote(null);
    try {
      const r = await window.ec.ttsSpeak(req());
      audio.current?.pause();
      audio.current = new Audio(mediaUrl(r.file));
      await audio.current.play();
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const place = async () => {
    setBusy('pôr');
    setNote(null);
    try {
      const r = await generateVoice({ ...req(), captions: prefs.captions });
      setNote(`Na timeline: ${r.duration.toFixed(1)} s na pista Voz IA${prefs.captions ? ', com legendas' : ''}.`);
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;

  return (
    <div className="panel-body vg">
      <p className="panel-sub">Escreve o texto, escolhe a voz e põe-na na timeline, na cabeça de leitura.</p>
      <div className="seg sm" role="radiogroup" aria-label="Motor de voz">
        <button role="radio" aria-checked={prefs.engine === 'edge'} className={prefs.engine === 'edge' ? 'on' : ''} onClick={() => set({ engine: 'edge', voice: voices.edge[0]?.id ?? 'pt-PT-DuarteNeural' })}>
          Grátis (Edge)
        </button>
        <button role="radio" aria-checked={prefs.engine === 'piper'} className={prefs.engine === 'piper' ? 'on' : ''} title="Voz neural no teu PC, sem internet (Piper). Na 1.ª vez baixa a voz (63 MB)." onClick={() => set({ engine: 'piper', voice: voices.piper?.[0]?.id ?? 'pt_PT-tugão-medium' })}>
          Local (Piper)
        </button>
        <button
          role="radio"
          aria-checked={prefs.engine === 'elevenlabs'}
          className={prefs.engine === 'elevenlabs' ? 'on' : ''}
          disabled={!voices.elevenlabs.length}
          title={voices.elevenlabs.length ? 'Vozes da tua conta ElevenLabs' : 'Precisa da chave ELEVENLABS_API_KEY'}
          onClick={() => set({ engine: 'elevenlabs', voice: voices.elevenlabs[0]?.id ?? '' })}
        >
          ElevenLabs
        </button>
      </div>
      <label className="vg-field">
        <span>Voz</span>
        <select className="input" value={prefs.voice} onChange={(e) => set({ voice: e.target.value })} aria-label="Voz">
          {list.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </label>
      <label className="vg-field">
        <span>Texto ({words} {words === 1 ? 'palavra' : 'palavras'})</span>
        <textarea className="input vg-text" value={text} maxLength={3000} rows={6} placeholder="Ex.: Sabia que uma casa parada seis meses perde valor todos os dias?" onChange={(e) => setText(e.target.value)} />
      </label>
      <label className="cm-slider">
        <span>Velocidade</span>
        <input className="range" type="range" min={-50} max={100} step={5} value={prefs.rate} aria-label="Velocidade" onChange={(e) => set({ rate: Number(e.target.value) })} />
        <span className="cm-val">{prefs.rate >= 0 ? '+' : ''}{prefs.rate}%</span>
      </label>
      {prefs.engine === 'edge' && (
        <label className="cm-slider">
          <span>Tom</span>
          <input className="range" type="range" min={-20} max={20} step={1} value={prefs.pitch} aria-label="Tom" onChange={(e) => set({ pitch: Number(e.target.value) })} />
          <span className="cm-val">{prefs.pitch >= 0 ? '+' : ''}{prefs.pitch} Hz</span>
        </label>
      )}
      <label className="sh-check">
        <input type="checkbox" checked={prefs.captions} onChange={(e) => set({ captions: e.target.checked })} /> Legendar a voz (com o estilo de legendas escolhido)
      </label>
      <div className="row">
        <button className="btn" disabled={!text.trim() || busy !== null} onClick={() => void listen()} title="Gera e toca a voz sem mexer na timeline">
          <Icon name="play" /> {busy === 'ouvir' ? 'A gerar…' : 'Ouvir'}
        </button>
        <button className="btn primary" disabled={!text.trim() || busy !== null} onClick={() => void place()} title="Põe a voz na pista Voz IA, na cabeça de leitura">
          <Icon name="spark" /> {busy === 'pôr' ? 'A gerar…' : 'Pôr na timeline'}
        </button>
      </div>
      {note && <p className="vg-note">{note}</p>}
    </div>
  );
}
