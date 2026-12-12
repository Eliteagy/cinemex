import type { Project } from '../types';

export interface TimedWord { w: string; s: number; e: number }
export type MistakeType = 'stutter' | 'filler' | 'retake' | 'false_start';
export interface Mistake {
  id: string;
  type: MistakeType;
  confidence: 'high' | 'medium' | 'low';
  recommend: 'cut' | 'review';
  score?: number;
  cut: { start: number; end: number };
  removes: string;
  keeps: string;
  context: string;
  note: string;
}
export interface CutRange { start: number; end: number }
export interface CutReview {
  n: number;
  at: number;
  from: string;
  to: string;
  kind: 'troca de plano' | 'corte' | 'repete' | 'contínuo';
  skipped: number | null;
  gap: number;
  before: string;
  after: string;
}
export interface SyncGraphic { id: string; anchor: string; guessed: boolean; word?: number; lead: number | null; ok: boolean; why: string; fix: number | null }
export interface SyncCut { at: number; beat: number; off: number; ok: boolean }
export interface SyncReport { graphics: SyncGraphic[]; cuts: SyncCut[]; beats: number; problems: number }

export function token(text: string): string;
export function jaccard(a: string[], b: string[]): number;
export function segmentWords(words: TimedWord[]): { id: number; a: number; b: number; start: number; end: number; text: string }[];
export function findMistakes(words: TimedWord[]): Mistake[];
export function mergeCuts(cuts: CutRange[]): CutRange[];
export function cutSeconds(cuts: CutRange[]): number;
export function applyCuts(p: Project, cuts: CutRange[], rippleDelete: (p: Project, from: number, to: number) => number): number;
export function mainTrack(p: Project): Project['tracks'][number] | null;
export function reviewCuts(p: Project, words?: TimedWord[]): CutReview[];
export function cutsMarkdown(list: CutReview[], title?: string): string;
export const SYNC: { leadMin: number; leadMax: number; lead: number; beatTolerance: number };
export function checkSync(p: Project, words?: TimedWord[]): SyncReport;
