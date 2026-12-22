import { z } from 'zod';

export const modelCapabilitySchema = z.enum([
  'text',
  'vision',
  'speech-recognition',
  'diarization',
  'speech-synthesis',
  'ocr',
  'handwriting',
  'embedding',
  'reranking',
  'image-generation',
]);

export const modelConnectionSchema = z.enum(['ollama', 'vllm', 'huggingface', 'custom']);
export type ModelCapability = z.infer<typeof modelCapabilitySchema>;
export type ModelConnection = z.infer<typeof modelConnectionSchema>;

/** Legacy Ollama connections predate modelConnection and use the reserved endpoint name. */
export function resolveModelConnection(connection: {
  name: string;
  modelConnection?: ModelConnection;
}): ModelConnection {
  if (connection.modelConnection) return connection.modelConnection;
  return connection.name.toLowerCase() === 'ollama' ? 'ollama' : 'custom';
}
