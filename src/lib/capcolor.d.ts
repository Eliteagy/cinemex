import type { CaptionOverride } from '../types';
export const BANDS: number;
export const GRAD_PRESETS: Record<string, [string, string]>;
export function cleanColors(o: unknown): Pick<CaptionOverride, 'wordColors' | 'gradient'>;
export function mix(a: string, b: string, t: number): string;
export function wordPaint(o: CaptionOverride | undefined, words: string[]): (string | string[] | null)[];
export function verticalWords(o: CaptionOverride | undefined, n: number): Set<number>;
export function bandColour(o: CaptionOverride | undefined, b: number): string | null;
export function bandEdges(y: number, lines: number, lineH: number): number[];
