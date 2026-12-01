// A live motion drawn in the sandboxed iframe (public/motion-frame.html). `ctl` gives the page a
// Player-like remote: seekTo / toggle / pause and frameupdate / play / pause / box events.
import { useEffect, useRef, type CSSProperties } from 'react';

export interface FrameSpec {
  tpl: string;
  props: Record<string, unknown>;
  w: number;
  h: number;
  fps: number;
  dur: number;
  autoPlay?: boolean;
  boxes?: boolean;
}
export type Box = { x: number; y: number; w: number; h: number } | null;

export class FrameCtl extends EventTarget {
  win: Window | null = null;
  private post(m: unknown) {
    this.win?.postMessage(m, '*');
  }
  seekTo(frame: number) {
    this.post({ t: 'cmd', c: 'seek', v: frame });
  }
  toggle() {
    this.post({ t: 'cmd', c: 'toggle' });
  }
  pause() {
    this.post({ t: 'cmd', c: 'pause' });
  }
  play() {
    this.post({ t: 'cmd', c: 'play' });
  }
}

export function MotionFrame({ spec, ctl, style, className }: { spec: FrameSpec; ctl?: FrameCtl; style?: CSSProperties; className?: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);
  const last = useRef(spec);
  last.current = spec;
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (!ref.current || e.source !== ref.current.contentWindow) return;
      const m = e.data as { t: string; frame?: number; box?: Box };
      if (m.t === 'ready') {
        ready.current = true;
        ref.current.contentWindow?.postMessage({ t: 'set', spec: last.current }, '*');
      } else if (ctl && m.t === 'frame') ctl.dispatchEvent(new CustomEvent('frameupdate', { detail: { frame: Number(m.frame) || 0 } }));
      else if (ctl && (m.t === 'play' || m.t === 'pause')) ctl.dispatchEvent(new Event(m.t));
      else if (ctl && m.t === 'box') ctl.dispatchEvent(new CustomEvent('box', { detail: m.box ?? null }));
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [ctl]);
  useEffect(() => {
    if (ctl) ctl.win = ref.current?.contentWindow ?? null;
  });
  const key = JSON.stringify(spec);
  useEffect(() => {
    if (ready.current) ref.current?.contentWindow?.postMessage({ t: 'set', spec }, '*');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return <iframe ref={ref} className={className} src="./motion-frame.html" sandbox="allow-scripts" title="Motion" style={{ border: 0, width: '100%', height: '100%', background: 'transparent', colorScheme: 'normal', ...style }} />;
}
