import type { Clip, Keyframes } from '../types';
export const SHAKES: Record<string, { label: string; dur: number; amp: number; ampY: number; rot: number; zoom: number; freq: number; decay: number; hits?: number[]; steps?: boolean; drop?: boolean; pull?: boolean }>;
export const SHAKE_IDS: string[];
export function shakeAt(id: string, t: number): { x: number; y: number; rot: number; zoom: number };
export function shakeKeyframes(clip: Clip, id: string, at?: number, fps?: number): Keyframes;
