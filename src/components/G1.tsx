// G1 on screen: the sphere (one WebGL picture copied to every place it appears), the button in the top
// bar and the capsule shown while G1 listens, thinks or speaks.
import { useEffect, useRef } from 'react';
import { useChat } from '../chat';
import { g1Level, useG1, type Phase } from '../g1';
import { createSphere, type Sphere, type SphereState } from '../lib/g1/sphere.js';
import { Icon } from './Icon';

const SIZE = 320;
let sphere: Sphere | null | undefined;
let last = 0;
let raf = 0;
const places = new Set<HTMLCanvasElement>();

function sphereState(): SphereState {
  const { phase, error } = useG1.getState();
  const chat = useChat.getState();
  if (phase === 'speaking') return 'SPEAKING';
  if (chat.running || phase === 'thinking' || phase === 'hearing') return 'THINKING';
  if (error) return 'ERROR';
  return phase === 'listening' || chat.open ? 'LISTENING' : 'SLEEPING';
}

function draw(t: number) {
  raf = 0;
  if (sphere === undefined || sphere?.dead) sphere = createSphere(SIZE);
  if (!sphere || !places.size) return;
  const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016);
  last = t;
  const state = sphereState();
  sphere.state(state);
  sphere.level(g1Level.value);
  sphere.frame(dt);
  for (const c of places) {
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'lighter';
    // Small, its thin lines lose light: draw it again over itself (more times when dim, asleep).
    for (let i = c.width > 80 ? 1 : state === 'SLEEPING' ? 4 : 2; i > 0; i--) g.drawImage(sphere.canvas, 0, 0, c.width, c.height);
    g.globalCompositeOperation = 'source-over';
  }
  // Asleep it stands still, so it takes nothing from the video.
  if (state === 'SLEEPING' && sphere.still) last = 0;
  else raf = requestAnimationFrame(draw);
}
const wakeUp = () => {
  if (!raf && places.size) raf = requestAnimationFrame(draw);
};
useG1.subscribe(wakeUp);
useChat.subscribe(wakeUp);

export function G1Ball({ size }: { size: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    places.add(c);
    wakeUp();
    return () => void places.delete(c);
  }, []);
  const px = Math.round(size * Math.min(2, window.devicePixelRatio || 1));
  return <canvas ref={ref} className="g1-ball" width={px} height={px} style={{ width: size, height: size }} aria-hidden="true" />;
}

export const PHASE_LABEL: Record<Phase, string> = { off: 'A dormir', listening: 'A ouvir', hearing: 'A perceber', thinking: 'A pensar', speaking: 'A falar' };

export function G1Button() {
  const open = useChat((s) => s.open);
  const running = useChat((s) => s.running);
  const phase = useG1((s) => s.phase);
  const mic = useG1((s) => s.mic);
  const state = running ? 'A trabalhar' : phase !== 'off' ? PHASE_LABEL[phase] : mic ? 'À espera de "Cinemex, ativar G1"' : 'Pede edições a escrever ou a falar';
  return (
    <button className={`btn g1-btn${open || phase !== 'off' ? ' on' : ''}`} aria-pressed={open} aria-label={`G1. ${state}`} title={`G1 · ${state} (Ctrl+K)`} onClick={() => useChat.getState().toggle()}>
      <G1Ball size={44} />
      <span>G1</span>
      {mic && <i className="g1-mic" aria-hidden="true" />}
    </button>
  );
}

export function G1Capsule() {
  const phase = useG1((s) => s.phase);
  const line = useG1((s) => s.line);
  const confirm = useG1((s) => s.confirm);
  const chatOpen = useChat((s) => s.open);
  if (!confirm && (phase === 'off' || chatOpen)) return null;
  const { sleep } = useG1.getState();
  return (
    <div className="g1-cap" role={confirm ? 'alertdialog' : 'status'} aria-label="G1">
      <G1Ball size={104} />
      <div className="g1-cap-body">
        <b>{confirm ? 'Precisa do teu clique' : PHASE_LABEL[phase]}</b>
        <p>{confirm ? `${confirm.label}?` : line || 'Diz o que queres fazer neste vídeo.'}</p>
        <div className="g1-cap-acts">
          {confirm ? (
            <>
              <button className="btn primary sm" onClick={() => confirm.answer(true)}>Confirmar</button>
              <button className="btn sm" onClick={() => confirm.answer(false)}>Cancelar</button>
            </>
          ) : (
            <>
              <button className="btn sm" onClick={sleep}>{phase === 'listening' || phase === 'hearing' ? 'Parar de ouvir' : 'Parar'}</button>
              <button className="btn sm" onClick={() => useChat.getState().toggle(true)}>Escrever</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Microphone button of the panel. */
export function G1Mic() {
  const phase = useG1((s) => s.phase);
  const running = useChat((s) => s.running);
  const on = phase !== 'off';
  return (
    <button type="button" className={`cl-send mic${on ? ' on' : ''}`} disabled={running && !on} aria-pressed={on} onClick={() => useG1.getState().listen()} title={on ? 'Parar de ouvir' : 'Falar com a G1'} aria-label={on ? 'Parar de ouvir' : 'Falar com a G1'}>
      <Icon name="mic" />
    </button>
  );
}
