import { z } from 'zod';

export const apiServiceFieldsSchema = z
  .record(
    z.string().min(1).max(100),
    z.union([z.string(), z.number().finite(), z.boolean(), z.null()]),
  )
  .refine((fields) => Object.keys(fields).length > 0);
export const apiServiceContractSchema = z
  .object({
    input: apiServiceFieldsSchema,
    output: z.array(apiServiceFieldsSchema).length(1),
  })
  .strict();

export const apiServiceDraftSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    agentId: z.string().min(1).max(128),
    method: z.enum(['GET', 'POST']),
    contract: apiServiceContractSchema.optional(),
    crud: z.boolean().optional(),
    slug: z
      .string()
      .trim()
      .regex(/^[a-z][a-z0-9-]{0,63}$/),
  })
  .strict();
export const apiServiceSchema = z.object({
  id: z.string().uuid(),
  revision: z.number().int().positive(),
  draft: apiServiceDraftSchema,
  published: apiServiceDraftSchema.nullable(),
});
export const apiServiceWriteSchema = z
  .object({
    revision: z.number().int().nonnegative(),
    draft: apiServiceDraftSchema,
  })
  .strict();
export const apiServiceRevisionSchema = z
  .object({ revision: z.number().int().positive() })
  .strict();
export type ApiServiceDraft = z.infer<typeof apiServiceDraftSchema>;
export type ApiService = z.infer<typeof apiServiceSchema>;
export type ApiServiceWrite = z.infer<typeof apiServiceWriteSchema>;
export const apiServicesConfigSchema = z.object({
  pageSize: z.number().int().min(1).max(100).default(20),
});
export const apiServiceResultSchema = z.object({
  id: z.string().uuid(),
  revision: z.number().int().positive(),
  input: apiServiceFieldsSchema,
  output: z.array(apiServiceFieldsSchema),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export const apiServiceResultUpdateSchema = z
  .object({
    revision: z.number().int().positive(),
    input: apiServiceFieldsSchema,
    output: z.array(apiServiceFieldsSchema),
  })
  .strict();
export type ApiServiceResult = z.infer<typeof apiServiceResultSchema>;
export type ApiServiceResultScope = { ownerId: string; tenantId?: string; serviceId: string };
export function getApiServiceDisplayPath(slug: string): string {
  return `/agents/${encodeURIComponent(slug)}/`;
}
export function getApiServicePath(slug: string): string {
  return `/api/v1${getApiServiceDisplayPath(slug)}`;
}
