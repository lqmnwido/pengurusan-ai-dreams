import { v4 } from 'uuid';
import type { PipelineStep } from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks';

export const stepLabels: Record<PipelineStep['kind'], TranslationKeys> = {
  model: 'com_pipeline_step',
  normalize: 'com_pipeline_normalize',
  chunk: 'com_pipeline_chunk',
  transcribe: 'com_pipeline_transcribe',
  diarize: 'com_pipeline_diarize',
  agent: 'com_pipeline_agent',
};
export function createStep(name: string, agentId?: string): PipelineStep {
  const base = { id: v4(), name, description: '', instructions: '' };
  return agentId ? { ...base, kind: 'agent', agentId } : { ...base, kind: 'model' };
}
