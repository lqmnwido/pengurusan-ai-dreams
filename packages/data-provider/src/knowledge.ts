import { z } from 'zod';

const source = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]+$/),
  name: z.string().trim().min(1).max(100),
  roles: z.array(z.string()).min(1),
});

export const knowledgeBaseSchema = z.object({
  enabled: z.boolean().default(false),
  datasetPageSize: z.number().int().min(1).max(100).default(20),
  maxDatasetFiles: z.number().int().min(1).max(10000).default(1000),
  bucketPageSize: z.number().int().min(1).max(1000).default(100),
  browseTimeoutMs: z.number().int().positive().default(10_000),
  importTimeoutMs: z.number().int().positive().default(30_000),
  maxImportBytes: z
    .number()
    .int()
    .positive()
    .default(25 * 1024 * 1024),
  sources: z
    .array(
      z.discriminatedUnion('kind', [
        source.extend({
          kind: z.literal('api'),
          baseUrl: z.string().url(),
          authorizationEnv: z.string().optional(),
        }),
        source.extend({
          kind: z.literal('minio'),
          endpoint: z.string().url(),
          region: z.string().default('us-east-1'),
          accessKeyIdEnv: z.string().min(1),
          secretAccessKeyEnv: z.string().min(1),
          buckets: z.array(z.string().regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/)).min(1),
        }),
      ]),
    )
    .default([])
    .refine((sources) => new Set(sources.map(({ id }) => id)).size === sources.length, {
      message: 'Knowledge Base source IDs must be unique',
    }),
});

export type KnowledgeBaseConfig = z.infer<typeof knowledgeBaseSchema>;
export type KnowledgeSource =
  | { id: string; name: string; kind: 'api' }
  | { id: string; name: string; kind: 'minio'; buckets: string[] };

export interface KnowledgeImport {
  sourceId: string;
  path: string;
  filename?: string;
  bucket?: string;
}

export interface KnowledgeBucketQuery {
  sourceId: string;
  bucket: string;
  prefix?: string;
  cursor?: string;
}

export interface KnowledgeBucketPage {
  folders: string[];
  objects: { key: string; size: number; modified?: string }[];
  nextCursor?: string;
}
