import { z } from 'zod';
import type { ModelCapability } from './modelCapabilities';
import { modelCapabilitySchema } from './modelCapabilities';

export const modelDetectionConfigSchema = z.object({
  enabled: z.boolean().default(true),
  timeoutMs: z.number().int().min(100).max(30000).default(5000),
  maxModels: z.number().int().min(1).max(1000).default(100),
  concurrency: z.number().int().min(1).max(16).default(4),
  maxResponseBytes: z.number().int().min(1024).max(16777216).default(2097152),
});
export const modelMetadataRequestSchema = z.object({
  connection: z.string().trim().min(1).max(100),
  models: z.array(z.string().trim().min(1).max(512)).min(1).max(1000),
});
export const modelMetadataResultSchema = z.object({
  id: z.string(),
  capabilities: z.array(modelCapabilitySchema),
  status: z.enum(['ready', 'not-installed', 'unsupported', 'unavailable', 'limited', 'disabled']),
});
export const modelMetadataResponseSchema = z.object({ models: z.array(modelMetadataResultSchema) });
export type ModelMetadataRequest = z.infer<typeof modelMetadataRequestSchema>;
export type ModelMetadataResult = z.infer<typeof modelMetadataResultSchema>;
export type ModelMetadataResponse = z.infer<typeof modelMetadataResponseSchema>;

const metadataSchema = z.object({
  capabilities: z.array(z.string()).optional(),
  pipeline_tag: z.string().optional(),
  task: z.string().optional(),
  architecture: z
    .object({
      input_modalities: z.array(z.string()).optional(),
      output_modalities: z.array(z.string()).optional(),
    })
    .optional(),
  model_type: z.union([z.string(), z.object({ embedding: z.object({}).optional() })]).optional(),
});
const taskCapabilities: Record<string, ModelCapability[]> = {
  'text-generation': ['text'],
  'text2text-generation': ['text'],
  'image-text-to-text': ['text', 'vision'],
  'image-to-text': ['text', 'vision'],
  'automatic-speech-recognition': ['speech-recognition'],
  'speaker-diarization': ['diarization'],
  'text-to-speech': ['speech-synthesis'],
  'text-to-audio': ['speech-synthesis'],
  'feature-extraction': ['embedding'],
  'sentence-similarity': ['embedding'],
  embedding: ['embedding'],
  embeddings: ['embedding'],
  rerank: ['reranking'],
  reranking: ['reranking'],
  'text-to-image': ['image-generation'],
  ocr: ['ocr'],
  handwriting: ['handwriting'],
};

/** Read task/capability fields only; never infer from the requested alias or server name. */
export function capabilitiesFromMetadata(value: unknown): ModelCapability[] {
  const parsed = metadataSchema.safeParse(value);
  if (!parsed.success) return [];
  const metadata = parsed.data;
  const capabilities = new Set<ModelCapability>();
  for (const value of metadata.capabilities ?? []) {
    const capability = modelCapabilitySchema.safeParse(value);
    if (capability.success) capabilities.add(capability.data);
    if (value === 'completion') capabilities.add('text');
  }
  for (const value of taskCapabilities[metadata.pipeline_tag ?? metadata.task ?? ''] ?? [])
    capabilities.add(value);
  if (metadata.architecture?.input_modalities?.includes('image')) capabilities.add('vision');
  if (metadata.architecture?.output_modalities?.includes('text')) capabilities.add('text');
  if (metadata.architecture?.output_modalities?.includes('image'))
    capabilities.add('image-generation');
  if (
    metadata.model_type === 'embedding' ||
    (typeof metadata.model_type === 'object' && metadata.model_type.embedding)
  )
    capabilities.add('embedding');
  return [...capabilities];
}
