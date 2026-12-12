export interface PipelineStageDef { id: string; label: string; gate?: boolean }
export interface PipelineDef { id: string; label: string; about: string; needs: 'video' | 'project' | 'brief'; paid: boolean; stages: PipelineStageDef[] }
export type StageStatus = 'pending' | 'running' | 'done' | 'waiting' | 'failed';
export interface RunStage { id: string; status: StageStatus; result?: unknown; error?: string; at?: number }
export interface Decision { stage: string; what: string; choice: unknown; why?: string; at: number }
export interface PipelineRun {
  id: string;
  pipeline: string;
  input: Record<string, unknown>;
  stage: number;
  stages: RunStage[];
  decisions: Decision[];
  data: Record<string, unknown>;
  created: number;
}
export interface ExplainerScript { title: string; sections: { title: string; narration: string; stat: { value: string; label: string } | null }[] }

export const PIPELINES: PipelineDef[];
export function pipelineById(id: string): PipelineDef | null;
export function newRun(pipelineId: string, input?: Record<string, unknown>, now?: number): PipelineRun;
export function current(run: PipelineRun): RunStage | null;
export function finished(run: PipelineRun): boolean;
export function start(run: PipelineRun): PipelineRun;
export function complete(run: PipelineRun, result?: unknown, data?: Record<string, unknown>, now?: number): PipelineRun;
export function fail(run: PipelineRun, error: unknown): PipelineRun;
export function approve(run: PipelineRun, choice?: unknown, now?: number): PipelineRun;
export function sendBack(run: PipelineRun, stageId: string, why?: string, now?: number): PipelineRun;
export function decide(run: PipelineRun, stage: string, what: string, choice: unknown, why?: string, now?: number): PipelineRun;
export function cleanScript(j: unknown): ExplainerScript;
export function scriptPrompt(brief: string, opts?: { seconds?: number; lang?: string }): string;
