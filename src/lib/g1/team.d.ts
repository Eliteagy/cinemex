import type { Word } from '../../types';
export type AgentId = 'corte' | 'legendas' | 'som' | 'revisor';
export interface Plan { summary: string; parts: { in: number; out: number; text: string }[]; mood: 'calma' | 'media' | 'forte'; model: string; warnings: string[] }
export interface Fix { t: number; clip: string | null; problem: string; what: string; who: 'legendas' | 'som' | 'corte' }
type Part = { in: number; out: number };
type W = Pick<Word, 'w' | 's' | 'e'>;
export const TEAM: { id: AgentId; name: string; color: string }[];
export function parseTeamOrder(text: string): { page: number | null; note: string } | null;
export function isYes(t: string): boolean;
export function isNo(t: string): boolean;
export function wordSheet(words: W[], max?: number): string;
export function planPrompt(o: { words: W[]; duration: number; note?: string }): string;
export function parsePlan(raw: unknown, duration: number): Plan;
export function voiceLevel(peaks: ArrayLike<number>): number;
export function snapParts(parts: Part[], peaks: ArrayLike<number> | null | undefined, words: W[], opts?: { rate?: number; pause?: number; air?: number }): Part[];
export function removals(clip: { start: number; in: number; out: number; speed?: number }, parts: Part[]): { from: number; to: number }[] | null;
export function lostWords(plan: { text: string }[], said: { w: string }[]): string[];
export function parseReview(text: string): { score: number; fixes: Fix[]; yours: string[] };
export const SAY: Record<string, string>;
