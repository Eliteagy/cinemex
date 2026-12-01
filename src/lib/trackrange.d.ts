import type { Keyframe, Project } from '../types';
export function underProject(project: Project, clipId: string): { project: Project; t0: number; t1: number };
export function pinKeyframes(keys: { t: number; x: number; y: number; s: number }[], x0: number, y0: number, opts?: { scale?: boolean; smooth?: number }): { px: Keyframe[]; py: Keyframe[]; scale?: Keyframe[] };
