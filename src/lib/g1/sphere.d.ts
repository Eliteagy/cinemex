export type SphereState = 'LISTENING' | 'THINKING' | 'SPEAKING' | 'SLEEPING' | 'ERROR';
export interface Sphere {
  canvas: HTMLCanvasElement;
  readonly dead: boolean;
  readonly still: boolean;
  state(s: SphereState): void;
  level(x: number): void;
  frame(dt: number): void;
}
export function createSphere(size?: number): Sphere | null;
