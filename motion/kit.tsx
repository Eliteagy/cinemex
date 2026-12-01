// Shared pieces of the motion templates (Remotion): common props, entrance/exit animation, eases.
// Everything is a pure function of the frame, so the Player preview and the rendered file match.
import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';

export type Entrance = 'subir' | 'escala' | 'desvanecer' | 'mascara' | 'esquerda' | 'nenhuma';
export type Exit = 'desvanecer' | 'descer' | 'escala' | 'nenhuma';
export type EaseName = 'apple' | 'apple_out' | 'apple_pop' | 'suave' | 'linear';

/** Props every template takes (the Motion page edits them; overlays leave bg empty = transparent). */
export interface Base {
  /** Background of the scene: '' = transparent (overlay over the video). */
  bg?: string;
  color?: string;
  textColor?: string;
  font?: string;
  /** Centre of the graphic in the frame, 0..1. */
  x?: number;
  y?: number;
  scale?: number;
  entrance?: Entrance;
  exit?: Exit;
  ease?: EaseName;
  /** Seconds of the entrance and of the exit. */
  inDur?: number;
  outDur?: number;
}

export const EASES: Record<EaseName, (t: number) => number> = {
  apple: Easing.bezier(0.37, 0, 0.63, 1),
  apple_out: Easing.bezier(0.165, 0.84, 0.44, 1),
  apple_pop: Easing.bezier(0.34, 1.56, 0.64, 1),
  suave: Easing.bezier(0.45, 0, 0.55, 1),
  linear: (t) => t,
};

export const DEFAULTS: Required<Base> = {
  bg: '',
  color: '#D4AF37',
  textColor: '#FFFFFF',
  font: 'Montserrat',
  x: 0.5,
  y: 0.5,
  scale: 1,
  entrance: 'subir',
  exit: 'desvanecer',
  ease: 'apple_out',
  inDur: 0.6,
  outDur: 0.4,
};

export const withBase = <T extends Base>(p: T): T & Required<Base> => ({ ...DEFAULTS, ...p } as T & Required<Base>);

/** 0..1 progress of a window that starts at `from` seconds and lasts `len`, eased. */
export function useProgress(from: number, len: number, ease: EaseName = 'apple_out'): number {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return interpolate(frame / fps, [from, from + Math.max(0.01, len)], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: EASES[ease],
  });
}

/** The frame size: the base unit of the templates is 1 % of the shorter side. */
export function useUnit(): { W: number; H: number; u: number } {
  const { width, height } = useVideoConfig();
  return { W: width, H: height, u: Math.min(width, height) / 100 };
}

/** Wraps a graphic: places it at x/y with scale, plays the entrance at the start and the exit at the end. */
export function Stage({ p, children, style }: { p: Required<Base>; children: ReactNode; style?: CSSProperties }) {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps;
  const total = durationInFrames / fps;
  const a = interpolate(t, [0, Math.max(0.01, p.inDur)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: EASES[p.ease] });
  const b = interpolate(t, [total - Math.max(0.01, p.outDur), total], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: EASES.apple });
  const { u } = useUnit();
  let opacity = 1;
  let ty = 0;
  let tx = 0;
  let sc = 1;
  let blur = 0;
  let clip = 'none';
  switch (p.entrance) {
    case 'subir': opacity *= a; ty += (1 - a) * 6 * u; blur += (1 - a) * 1.2 * u; break;
    case 'escala': opacity *= Math.min(1, a * 2); sc *= 0.6 + 0.4 * EASES.apple_pop(a); break;
    case 'desvanecer': opacity *= a; break;
    case 'mascara': clip = `inset(0 ${(1 - a) * 100}% 0 0)`; break;
    case 'esquerda': opacity *= a; tx -= (1 - a) * 10 * u; break;
    default: break;
  }
  if (p.exit !== 'nenhuma' && p.outDur > 0) {
    switch (p.exit) {
      case 'desvanecer': opacity *= 1 - b; break;
      case 'descer': opacity *= 1 - b; ty += b * 5 * u; break;
      case 'escala': opacity *= 1 - b; sc *= 1 - 0.3 * b; break;
      default: break;
    }
  }
  return (
    <AbsoluteFill style={{ background: p.bg || 'transparent' }}>
      <div
        data-mo-graphic
        style={{
          position: 'absolute',
          left: `${p.x * 100}%`,
          top: `${p.y * 100}%`,
          transform: `translate(-50%, -50%) translate(${tx}px, ${ty}px) scale(${sc * p.scale})`,
          opacity,
          filter: blur > 0.05 ? `blur(${blur}px)` : undefined,
          clipPath: clip,
          fontFamily: `'${p.font}', 'Segoe UI', sans-serif`,
          color: p.textColor,
          ...style,
        }}
      >
        {children}
      </div>
    </AbsoluteFill>
  );
}

/** Mixes a #RRGGBB colour with white (k > 0) or black (k < 0). */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(k >= 0 ? c + (255 - c) * k : c * (1 + k)));
  return `rgb(${ch.join(',')})`;
}

export function rgba(hex: string, a: number): string {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Glass plate used by cards and lower thirds (dark, blurred-looking, thin light border). */
export function glass(u: number, accent: string): CSSProperties {
  return {
    background: 'linear-gradient(160deg, rgba(28,28,32,0.86), rgba(12,12,14,0.78))',
    border: `${Math.max(1, 0.18 * u)}px solid ${rgba(accent, 0.55)}`,
    borderRadius: 2.4 * u,
    boxShadow: `0 ${1.2 * u}px ${4 * u}px rgba(0,0,0,0.45), 0 0 ${3 * u}px ${rgba(accent, 0.35)}, inset 0 ${0.2 * u}px 0 rgba(255,255,255,0.08)`,
  };
}

/** Metallic gradient text for the accent colour (gold by default). */
export function metal(accent: string): CSSProperties {
  return {
    background: `linear-gradient(180deg, ${shade(accent, 0.55)} 0%, ${accent} 45%, ${shade(accent, -0.35)} 100%)`,
    WebkitBackgroundClip: 'text',
    backgroundClip: 'text',
    color: 'transparent',
  };
}
