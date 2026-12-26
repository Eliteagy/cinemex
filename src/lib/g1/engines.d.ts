import type { AiProvider } from '../../types';
export type EngineChoice = 'auto' | AiProvider;
export const ORDER: AiProvider[];
export function enginesFor(choice: EngineChoice, installed?: Partial<Record<AiProvider, boolean>>, down?: Partial<Record<AiProvider, number>>, now?: number): AiProvider[];
export function shouldMoveOn(o: { code?: string; error?: string; usedTools: boolean }): boolean;
export function withRecap(text: string, messages: { role: string; text: string }[]): string;
export const CLICK_TOOLS: Record<string, string>;
export function doneLines(tools: { id: string; tool: string; area: string; ok?: boolean }[]): { id: string; ok?: boolean; text: string }[];
