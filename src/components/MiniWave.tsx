// Small waveform of a library sound or track (Efeitos / Música lists). Peaks come from the main
// process (ffmpeg, 100 per second) only when the row scrolls into view; at most 3 at a time, and
// each file once per session.
import { useEffect, useRef, useState } from 'react';
import { decodePeaks } from '../lib/project';

const cache = new Map<string, Promise<string | null>>();
let running = 0;
const queue: (() => void)[] = [];
function load(file: string) {
  let p = cache.get(file);
  if (!p) {
    p = new Promise<string | null>((resolve) => {
      const go = () => {
        running++;
        window.ec
          .peaks(file)
          .catch(() => null)
          .then((r) => {
            running--;
            queue.shift()?.();
            resolve(r);
          });
      };
      if (running < 3) go();
      else queue.push(go);
    });
    cache.set(file, p);
  }
  return p;
}

export function MiniWave({ file, width = 64, height = 18 }: { file: string; width?: number; height?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [peaks, setPeaks] = useState<string | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    let live = true;
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      void load(file).then((p) => live && setPeaks(p));
    });
    io.observe(c);
    return () => {
      live = false;
      io.disconnect();
    };
  }, [file]);
  useEffect(() => {
    const c = ref.current;
    if (!c || !peaks) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(width * dpr);
    c.height = Math.round(height * dpr);
    const g = c.getContext('2d');
    if (!g) return;
    const p = decodePeaks(peaks);
    let max = 1;
    for (const v of p) if (v > max) max = v;
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = getComputedStyle(c).color;
    const bars = Math.max(8, Math.floor(width / 2));
    const bw = c.width / bars;
    for (let i = 0; i < bars; i++) {
      const a = Math.floor((i / bars) * p.length);
      const b = Math.max(a + 1, Math.floor(((i + 1) / bars) * p.length));
      let v = 0;
      for (let j = a; j < b; j++) v = Math.max(v, p[j]!);
      const h = Math.max(1, (v / max) * c.height);
      g.fillRect(i * bw, (c.height - h) / 2, Math.max(1, bw - dpr), h);
    }
  }, [peaks, width, height]);
  return <canvas ref={ref} className="mini-wave" style={{ width, height }} aria-hidden />;
}
