import { z } from 'zod';
import { modelCapabilitySchema } from './modelCapabilities';

export const modelInstallConfigSchema = z.object({
  enabled: z.boolean().default(true),
  timeoutMs: z.number().int().min(1000).max(86400000).default(1800000),
  maxConcurrent: z.number().int().min(1).max(8).default(1),
  maxLayers: z.number().int().min(1).max(4096).default(256),
  maxFrameBytes: z.number().int().min(1024).max(1048576).default(65536),
  heartbeatMs: z.number().int().min(1000).max(60000).default(15000),
});
export const modelInstallRequestSchema = z.object({
  connection: z.string().trim().min(1).max(100),
  model: z
    .string()
    .trim()
    .min(1)
    .max(512)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]*$/)
    .refine((value) => !value.includes('://') && !value.split('/').includes('..')),
});
export const modelInstallCodeSchema = z.enum([
  'MODEL_INSTALL_FORBIDDEN',
  'MODEL_INSTALL_DISABLED',
  'MODEL_INSTALL_UNSUPPORTED',
  'MODEL_INSTALL_BUSY',
  'MODEL_INSTALL_NOT_FOUND',
  'MODEL_INSTALL_AUTH',
  'MODEL_INSTALL_UNAVAILABLE',
  'MODEL_INSTALL_INVALID_RESPONSE',
  'MODEL_INSTALL_VERIFY_FAILED',
  'MODEL_INSTALL_FAILED',
  'MODEL_INSTALL_CANCELLED',
  'MODEL_INSTALL_TIMEOUT',
]);
export const modelInstallProgressSchema = z.object({
  type: z.literal('progress'),
  stage: z.enum(['checking', 'downloading', 'verifying']),
  completed: z.number().nonnegative(),
  total: z.number().nonnegative(),
});
export const modelInstallCompleteSchema = z.object({
  type: z.literal('complete'),
  model: z.string(),
  capabilities: z.array(modelCapabilitySchema),
  alreadyInstalled: z.boolean(),
});
export const modelInstallEventSchema = z.discriminatedUnion('type', [
  modelInstallProgressSchema,
  modelInstallCompleteSchema,
  z.object({ type: z.literal('error'), code: modelInstallCodeSchema }),
]);
export type ModelInstallRequest = z.infer<typeof modelInstallRequestSchema>;
export type ModelInstallProgress = z.infer<typeof modelInstallProgressSchema>;
export type ModelInstallComplete = z.infer<typeof modelInstallCompleteSchema>;
export type ModelInstallCode = z.infer<typeof modelInstallCodeSchema>;
export class ModelInstallError extends Error {
  constructor(public code: ModelInstallCode) {
    super(code);
  }
}
