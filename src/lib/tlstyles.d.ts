import type { Clip, Project, Track } from '../types';

export type TlStyle = 'davinci' | 'premiere' | 'ae' | 'capcut';
export const TL_STYLES: TlStyle[];
export const TL_STYLE_NAMES: Record<TlStyle, string>;
export const TL_STYLE_ORDER: TlStyle[];
export function isTlStyle(s: unknown): s is TlStyle;
export function editPoints(p: Project): number[];
export function prevEdit(p: Project, t: number): number;
export function nextEdit(p: Project, t: number): number | null;
export function mainTrack(p: Project): Track | null;
export function magnetize(p: Project): number;
export function hasGaps(p: Project): boolean;
export interface AeLayer {
  clip: Clip;
  track: Track;
  n: number;
}
export function aeLayers(p: Project): AeLayer[];
export function moveLayer(p: Project, id: string, dir: 'up' | 'down', makeTrack?: () => Track): string | null;
export function keyTimes(c: Clip, props?: string[]): number[];
export function stepKey(clips: Clip[], t: number, dir: number): number | null;
