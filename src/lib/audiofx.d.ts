import type { Track } from '../types';

export type EqType = 'lowshelf' | 'peaking' | 'highshelf';
export interface EqBand {
  type: EqType;
  f: number;
  g: number;
  q: number;
}
export interface TrackMix {
  gain: number;
  pan: number;
  solo: boolean;
  hp: number;
  eq: { on: boolean; bands: EqBand[] };
  comp: { on: boolean; threshold: number; ratio: number; attack: number; release: number; makeup: number };
  gate: { on: boolean; threshold: number };
  deess: { on: boolean; amount: number };
  denoise: { on: boolean; amount: number };
  voice: { on: boolean };
  reverb: { on: boolean; mix: number; size: number };
}
export interface MasterMix {
  gain: number;
  limiter: boolean;
  ceiling: number;
}
export interface GainKey {
  t: number;
  db: number;
}
export const EQ_TYPES: EqType[];
export const EQ_DEFAULT: EqBand[];
export const FX_LIST: [string, string][];
export function dbToLin(db: number): number;
export function cleanMix(raw: unknown): TrackMix;
export function cleanMaster(raw: unknown): MasterMix;
export function cleanGainKeys(raw: unknown, dur?: number): GainKey[];
export function gainAt(keys: unknown, t: number): number;
export function gainExpr(keys: unknown): string | null;
export function trackFilters(mix: unknown): string[];
export function masterFilters(master: unknown, normalize?: boolean): string[];
export function audibleTracks(tracks: Pick<Track, 'id' | 'muted' | 'mix'>[]): Set<string>;
