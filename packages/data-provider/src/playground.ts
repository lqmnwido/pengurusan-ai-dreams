import { z } from 'zod';
import type { TestConfiguration } from './management';

export const playgroundConfigSchema = z.object({
  enabled: z.boolean().default(true),
  historyEnabled: z.boolean().default(true),
  historyPageSize: z.number().int().min(1).max(100).default(20),
  maxSavedPromptChars: z.number().int().positive().default(100000),
  timeoutMs: z.number().int().positive().max(2147483647).default(120000),
  maxResponseBytes: z.number().int().positive().default(4194304),
});

export const playgroundRequest = z
  .object({
    endpoint: z.string().min(1),
    model: z.string().min(1),
    prompt: z.string().trim().min(1),
  })
  .strict();

export type PlaygroundRequest = z.infer<typeof playgroundRequest>;
export type PlaygroundResult = {
  output: string;
  elapsedMs: number;
  tokens?: number;
  configuration?: TestConfiguration;
};
