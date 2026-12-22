import { z } from 'zod';

export const datasetInputSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(4000).default(''),
    tags: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
    fileIds: z.array(z.string().min(1).max(200)).refine((ids) => new Set(ids).size === ids.length),
  })
  .strict();
export const datasetSchema = datasetInputSchema.extend({
  id: z.string().uuid(),
  revision: z.number().int().positive(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export const datasetWriteSchema = datasetInputSchema.extend({
  revision: z.number().int().positive(),
});
export const testConfigurationSchema = z
  .object({
    endpoint: z.string().min(1).max(200),
    model: z.string().min(1).max(300),
    agentId: z.string().min(1).max(200).optional(),
    agentName: z.string().max(300).optional(),
    parameters: z
      .object({
        temperature: z.number().nullish(),
        top_p: z.number().nullish(),
        max_tokens: z.number().nullish(),
        frequency_penalty: z.number().nullish(),
        presence_penalty: z.number().nullish(),
        stop: z.array(z.string()).nullish(),
      })
      .strict()
      .default({}),
  })
  .strict();
export const savedTestInputSchema = z
  .object({
    id: z.string().uuid(),
    title: z.string().trim().min(1).max(200),
    prompt: z.string().min(1),
    output: z.string().min(1),
    elapsedMs: z.number().finite().nonnegative(),
    tokens: z.number().int().nonnegative().optional(),
    configuration: testConfigurationSchema,
  })
  .strict();
export const savedTestSchema = savedTestInputSchema.extend({ createdAt: z.string().datetime() });
export const savedTestSummarySchema = savedTestSchema.omit({ prompt: true, output: true });
export const managementPageSchema = <T extends z.ZodTypeAny>(item: T) =>
  z.object({
    items: z.array(item),
    total: z.number().int().nonnegative(),
    offset: z.number().int().nonnegative(),
    limit: z.number().int().positive(),
  });
export type DatasetInput = z.infer<typeof datasetInputSchema>;
export type Dataset = z.infer<typeof datasetSchema>;
export type TestConfiguration = z.infer<typeof testConfigurationSchema>;
export type SavedTestInput = z.infer<typeof savedTestInputSchema>;
export type SavedTest = z.infer<typeof savedTestSchema>;
export type SavedTestSummary = z.infer<typeof savedTestSummarySchema>;
export type ManagementPage<T> = { items: T[]; total: number; offset: number; limit: number };
