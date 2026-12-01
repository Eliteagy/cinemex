// Sandboxed motion preview (public/motion-frame.html, built by vite.frame.config.ts). The Motion page
// shows every live motion through this iframe (sandbox="allow-scripts", no same-origin, no preload),
// so code written by an AI never runs next to window.ec. Talks to the page only with postMessage.
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Player, type PlayerRef } from '@remotion/player';
import { MotionView } from '../motion/view';
import { loadMotionFonts } from '../motion/fonts';

void loadMotionFonts();

interface Spec {
  tpl: string;
  props: Record<string, unknown>;
  w: number;
  h: number;
  fps: number;
  dur: number;
  autoPlay?: boolean;
  /** Report the graphic's box (for the scale handles). */
  boxes?: boolean;
}
type In = { t: 'set'; spec: Spec } | { t: 'cmd'; c: 'toggle' | 'play' | 'pause' | 'seek'; v?: number };

const send = (m: unknown) => window.parent.postMessage(m, '*');

function App() {
  const [spec, setSpec] = useState<Spec | null>(null);
  const ref = useRef<PlayerRef>(null);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== window.parent) return;
      const m = e.data as In;
      if (m?.t === 'set') setSpec(m.spec);
      else if (m?.t === 'cmd') {
        const p = ref.current;
        if (!p) return;
        if (m.c === 'toggle') p.toggle();
        else if (m.c === 'play') p.play();
        else if (m.c === 'pause') p.pause();
        else if (m.c === 'seek') p.seekTo(Math.max(0, Math.round(Number(m.v) || 0)));
      }
    };
    window.addEventListener('message', on);
    send({ t: 'ready' });
    return () => window.removeEventListener('message', on);
  }, []);
  useEffect(() => {
    const p = ref.current;
    if (!p) return;
    const box = () => {
      if (!spec?.boxes) return;
      const g = document.querySelector('[data-mo-graphic]') as HTMLElement | null;
      const r = g?.getBoundingClientRect();
      send({ t: 'box', box: r ? { x: r.left / innerWidth, y: r.top / innerHeight, w: r.width / innerWidth, h: r.height / innerHeight } : null });
    };
    const f = (e: { detail: { frame: number } }) => (send({ t: 'frame', frame: e.detail.frame }), box());
    const play = () => send({ t: 'play' });
    const pause = () => send({ t: 'pause' });
    p.addEventListener('frameupdate', f);
    p.addEventListener('play', play);
    p.addEventListener('pause', pause);
    box();
    return () => (p.removeEventListener('frameupdate', f), p.removeEventListener('play', play), p.removeEventListener('pause', pause));
  });
  if (!spec) return null;
  return (
    <Player
      ref={ref}
      component={MotionView as never}
      inputProps={{ tpl: spec.tpl, props: spec.props }}
      durationInFrames={Math.max(1, Math.round(spec.dur * spec.fps))}
      compositionWidth={spec.w}
      compositionHeight={spec.h}
      fps={spec.fps}
      autoPlay={spec.autoPlay !== false}
      loop
      acknowledgeRemotionLicense
      style={{ width: '100%', height: '100%' }}
    />
  );
}

createRoot(document.getElementById('root')!).render(<App />);
