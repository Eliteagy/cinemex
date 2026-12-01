import type { Project } from '../types';
export interface ReelSummary { length: number; format: string; captions: string[]; graphics: string[]; cuts: number[]; music: boolean; sfx: number }
export interface ViralReport {
  score: number;
  swipe: { second: number; why: string };
  hook: { current: string; verdict: 'forte' | 'médio' | 'fraco'; better: string[] };
  fixes: { at: number; fix: string }[];
  retention: string[];
  caption: string;
  cta: string;
}
export function reelSummary(project: Project): ReelSummary;
export function viralPrompt(s: ReelSummary, opts?: { niche?: string; goal?: string }): string;
export function cleanViral(j: unknown, length?: number): ViralReport | null;
