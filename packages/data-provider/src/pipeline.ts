import { z } from 'zod';

export const pipelinesConfigSchema = z.object({
  enabled: z.boolean().default(true),
  pageSize: z.number().int().min(1).max(100).default(20),
  maxSteps: z.number().int().min(1).max(50).default(20),
  maxTools: z.number().int().min(0).max(200).default(200),
});

export const pipelineModelSchema = z
  .object({
    provider: z.string().trim().min(1).max(200),
    model: z.string().trim().min(1).max(300),
  })
  .strict();
const configuration = z
  .object({
    model: pipelineModelSchema.nullable().default(null),
    tools: z
      .array(z.string().trim().min(1).max(500))
      .max(200)
      .default([])
      .refine((tools) => new Set(tools).size === tools.length),
  })
  .strict();
const step = z.object({
  description: z.string().trim().max(4000).optional(),
  configuration: configuration.optional(),
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
});
export const agentPipelineIdSchema = z.union([z.string().uuid(), z.literal('')]).optional();
export const pipelineStepSchema = z.discriminatedUnion('kind', [
  step.extend({ kind: z.literal('model'), instructions: z.string().trim().max(8000) }).strict(),
  step
    .extend({
      kind: z.literal('normalize'),
      sampleRate: z.number().int().min(8000).max(192000),
      channels: z.number().int().min(1).max(2),
    })
    .strict(),
  step
    .extend({
      kind: z.literal('chunk'),
      seconds: z.number().int().min(1).max(86400),
      overlap: z.number().int().min(0).max(3600),
    })
    .strict(),
  step
    .extend({
      kind: z.literal('transcribe'),
      model: z.string().trim().max(200),
      language: z.string().trim().min(1).max(30),
    })
    .strict(),
  step
    .extend({
      kind: z.literal('diarize'),
      model: z.string().trim().max(200),
      speakers: z.number().int().min(0).max(100),
    })
    .strict(),
  step
    .extend({
      kind: z.literal('agent'),
      agentId: z.string().trim().min(1).max(200),
      instructions: z.string().trim().max(8000),
    })
    .strict(),
]);
export const pipelineInputSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(4000),
    steps: z
      .array(pipelineStepSchema)
      .min(1)
      .refine((steps) => steps.every((item) => item.kind !== 'model' || item.configuration?.model))
      .max(50)
      .refine((steps) => new Set(steps.map(({ id }) => id)).size === steps.length)
      .refine((steps) =>
        steps.every((item) => item.kind !== 'chunk' || item.overlap < item.seconds),
      ),
  })
  .strict();
export const pipelineSchema = pipelineInputSchema.extend({
  id: z.string().uuid(),
  revision: z.number().int().positive(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export const pipelineWriteSchema = pipelineInputSchema.extend({
  revision: z.number().int().positive(),
});
export type Pipeline = z.infer<typeof pipelineSchema>;
export type PipelineInput = z.infer<typeof pipelineInputSchema>;
export type PipelineStep = z.infer<typeof pipelineStepSchema>;
export type PipelinesConfig = z.infer<typeof pipelinesConfigSchema>;
export type PipelineModel = z.infer<typeof pipelineModelSchema>;

export function pipelineParameters(model: string) {
  return {
    model,
    temperature: null,
    maxContextTokens: null,
    max_context_tokens: null,
    max_output_tokens: null,
    top_p: null,
    frequency_penalty: null,
    presence_penalty: null,
  };
}
