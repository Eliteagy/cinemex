import type { Word } from '../types';
import type { Chapter } from './aivideo';

export interface ClipSpan {
  start: number;
  in: number;
  out: number;
  speed?: number;
}
export interface Notes {
  summary: string[];
  keyPoints: string[];
  chapters: Chapter[];
  at: number;
}
export interface NoteLine {
  i: number;
  text: string;
  s: number;
  e: number;
  /** Timeline time (null when that moment was cut out of the timeline). */
  at: number | null;
  hit: boolean;
}
export function sourceToTimeline(clip: ClipSpan, t: number): number | null;
export function timelineTime(clips: ClipSpan[], t: number): number | null;
export function noteLines(words: Word[], o?: { clips?: ClipSpan[] | null; query?: string }): NoteLine[];
export function notesPrompt(lines: string, o?: { language?: string }): string;
export function parseNotes(json: unknown, duration?: number): Notes;
export const NOTE_FORMATS: ('md' | 'txt' | 'srt' | 'json')[];
export function transcriptExport(words: Word[], notes: Notes | null | undefined, fmt: 'md' | 'txt' | 'srt' | 'json', o?: { title?: string; source?: string }): string;
