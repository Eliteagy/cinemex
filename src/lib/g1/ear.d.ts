export function createCutter(): {
  readonly talking: boolean;
  drop(): void;
  push(f: Float32Array, o: { pause: number; max: number }): { level: number; piece: Int16Array | null };
};
export function parseWake(text: string): { wake: boolean; rest: string };
export function isSleep(text: string): boolean;
export function spoken(text: string): string;
