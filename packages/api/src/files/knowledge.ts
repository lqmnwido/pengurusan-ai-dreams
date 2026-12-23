import { z } from 'zod';
import path from 'node:path';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { mkdir, unlink } from 'node:fs/promises';
import { GetObjectCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import {
  EModelEndpoint,
  EToolResources,
  inferMimeType,
  mergeFileConfig,
} from 'librechat-data-provider';
import type {
  KnowledgeBaseConfig,
  KnowledgeSource,
  KnowledgeBucketQuery,
  KnowledgeBucketPage,
} from 'librechat-data-provider';
import type { NextFunction, Response } from 'express';
import type { SafeErrorMetadata } from '~/utils/errors';
import type { ServerRequest } from '~/types';
import { getSafeErrorMetadata } from '~/utils/errors';
import { sanitizeFilename } from '~/utils/files';

type Source = KnowledgeBaseConfig['sources'][number];

const importRequest = z.object({
  sourceId: z.string().min(1).max(100),
  path: z.string().trim().min(1).max(1024),
  bucket: z.string().optional(),
  filename: z.string().trim().min(1).max(255).optional(),
});

type ImportIssue = 'invalid' | 'too_large' | 'unavailable';
class KnowledgeImportError extends Error {
  constructor(readonly issue: ImportIssue) {
    super(issue);
  }
}

function configuredUrl(value: string): URL {
  const url = new URL(value);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new KnowledgeImportError('unavailable');
  }
  return url;
}

function apiDocumentUrl(base: string, document: string): URL {
  const segments = document.split('/');
  if (
    segments.some(
      (segment) =>
        !segment || segment === '.' || segment === '..' || !/^[a-zA-Z0-9._~-]+$/.test(segment),
    )
  ) {
    throw new KnowledgeImportError('invalid');
  }
  const url = configuredUrl(base);
  url.pathname = `${url.pathname.replace(/\/$/, '')}/${segments.join('/')}`;
  return url;
}

async function* readBounded(body: ReadableStream<Uint8Array>, maxBytes: number) {
  const reader = body.getReader();
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) {
        return;
      }
      total += value.byteLength;
      if (total > maxBytes) {
        throw new KnowledgeImportError('too_large');
      }
      yield value;
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

function availableSources(req: ServerRequest): Source[] {
  return (
    req.config?.knowledgeBase?.sources.filter(
      (source) => req.user?.role != null && source.roles.includes(req.user.role),
    ) ?? []
  );
}

function publicSource(source: Source): KnowledgeSource {
  const { id, name, kind } = source;
  if (kind === 'minio') {
    return { id, name, kind, buckets: source.buckets };
  }
  return { id, name, kind };
}

type Handler = (req: ServerRequest, res: Response, next: NextFunction) => Promise<void>;

type BucketSource = Extract<Source, { kind: 'minio' }>;
export type KnowledgeBucketReader = (
  source: BucketSource,
  query: KnowledgeBucketQuery,
  limit: number,
  signal: AbortSignal,
) => Promise<KnowledgeBucketPage>;

function sourceClient(source: BucketSource, getSecret: (key: string) => string | undefined) {
  const accessKeyId = getSecret(source.accessKeyIdEnv);
  const secretAccessKey = getSecret(source.secretAccessKeyEnv);
  if (!accessKeyId || !secretAccessKey) throw new KnowledgeImportError('unavailable');
  return new S3Client({
    endpoint: configuredUrl(source.endpoint).href,
    region: source.region,
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
    maxAttempts: 1,
  });
}

export function createKnowledgeBucketReader(
  getSecret: (key: string) => string | undefined,
): KnowledgeBucketReader {
  return async (source, query, limit, signal) => {
    const client = sourceClient(source, getSecret);
    try {
      const page = await client.send(
        new ListObjectsV2Command({
          Bucket: query.bucket,
          Prefix: query.prefix,
          Delimiter: '/',
          ContinuationToken: query.cursor,
          MaxKeys: limit,
        }),
        { abortSignal: signal },
      );
      return {
        folders: (page.CommonPrefixes ?? []).flatMap(({ Prefix }) => (Prefix ? [Prefix] : [])),
        objects: (page.Contents ?? []).flatMap(({ Key, Size, LastModified }) =>
          Key && !Key.endsWith('/')
            ? [{ key: Key, size: Size ?? 0, modified: LastModified?.toISOString() }]
            : [],
        ),
        nextCursor: page.IsTruncated ? page.NextContinuationToken : undefined,
      };
    } finally {
      client.destroy();
    }
  };
}

const bucketQuery = z.object({
  sourceId: z.string().min(1).max(100),
  bucket: z.string().min(1).max(63),
  prefix: z.string().max(1024).default(''),
  cursor: z.string().min(1).max(8192).optional(),
});

export function createKnowledgeHandlers({
  configured,
  readBucket,
  canUseFileSearch,
  getSecret,
  logError,
}: {
  configured: () => boolean;
  readBucket: KnowledgeBucketReader;
  canUseFileSearch: (req: ServerRequest) => Promise<boolean>;
  getSecret: (key: string) => string | undefined;
  logError: (error: SafeErrorMetadata) => void;
}): { list: Handler; browse: Handler; stage: Handler } {
  const permitted = async (req: ServerRequest, res: Response): Promise<boolean> => {
    if (!configured() || !req.config?.knowledgeBase?.enabled) {
      res.sendStatus(404);
      return false;
    }
    if (!req.user?.id || !(await canUseFileSearch(req))) {
      res.sendStatus(403);
      return false;
    }
    return true;
  };

  const list: Handler = async (req, res) => {
    if (await permitted(req, res)) {
      res.json(availableSources(req).map(publicSource));
    }
  };

  const browse: Handler = async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!(await permitted(req, res))) return;
    const query = bucketQuery.safeParse(req.query);
    if (!query.success) {
      res.status(400).json({ code: 'KNOWLEDGE_BUCKET_INVALID' });
      return;
    }
    const source = availableSources(req).find(({ id }) => id === query.data.sourceId);
    if (source?.kind !== 'minio' || !source.buckets.includes(query.data.bucket)) {
      res.status(403).json({ code: 'KNOWLEDGE_BUCKET_FORBIDDEN' });
      return;
    }
    const config = req.config!.knowledgeBase!;
    const controller = new AbortController();
    const stop = () => controller.abort();
    res.once('close', stop);
    try {
      const page = await readBucket(
        source,
        query.data,
        config.bucketPageSize,
        AbortSignal.any([controller.signal, AbortSignal.timeout(config.browseTimeoutMs)]),
      );
      if (!res.destroyed) res.json(page);
    } catch (error) {
      logError(getSafeErrorMetadata(error));
      if (!res.destroyed) res.status(502).json({ code: 'KNOWLEDGE_BUCKET_UNAVAILABLE' });
    } finally {
      res.off('close', stop);
    }
  };

  const stage: Handler = async (req, res, next) => {
    if (!(await permitted(req, res))) {
      return;
    }
    const request = importRequest.safeParse(req.body);
    if (!request.success) {
      res.status(400).json({ code: 'invalid' });
      return;
    }
    const { sourceId, path: document, filename, bucket } = request.data;
    const source = availableSources(req).find(({ id }) => id === sourceId);
    if (!source || !req.user?.id || !req.config?.knowledgeBase) {
      res.sendStatus(403);
      return;
    }
    if (source.kind === 'minio' && (!bucket || !source.buckets.includes(bucket))) {
      res.sendStatus(403);
      return;
    }
    const uploads = req.config.paths?.uploads;
    if (!uploads) {
      res.status(502).json({ code: 'unavailable' });
      return;
    }

    const fileId = randomUUID();
    const directory = path.join(uploads, 'temp', req.user.id);
    const destination = path.join(directory, fileId);
    const controller = new AbortController();
    const stop = () => controller.abort();
    res.once('close', stop);
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(req.config.knowledgeBase.importTimeoutMs),
    ]);
    let client: S3Client | undefined;
    let staged = false;
    try {
      let contentType = '';
      let body: ReadableStream<Uint8Array> | null;
      if (source.kind === 'api') {
        const authorization = source.authorizationEnv && getSecret(source.authorizationEnv);
        if (source.authorizationEnv && !authorization) {
          throw new KnowledgeImportError('unavailable');
        }
        const response = await fetch(apiDocumentUrl(source.baseUrl, document), {
          headers: authorization ? { Authorization: authorization } : undefined,
          redirect: 'error',
          signal,
        });
        if (!response.ok) {
          throw new KnowledgeImportError('unavailable');
        }
        body = response.body;
        contentType = response.headers.get('content-type') ?? '';
      } else {
        client = sourceClient(source, getSecret);
        const object = await client.send(new GetObjectCommand({ Bucket: bucket, Key: document }), {
          abortSignal: signal,
        });
        body = object.Body?.transformToWebStream() ?? null;
        contentType = object.ContentType ?? '';
      }
      if (!body) {
        throw new KnowledgeImportError('unavailable');
      }
      const originalname = sanitizeFilename(path.posix.basename(filename ?? document));
      if (!originalname || originalname === '.' || originalname === '..') {
        await body.cancel();
        throw new KnowledgeImportError('invalid');
      }
      const maxBytes = Math.min(
        req.config.knowledgeBase.maxImportBytes,
        mergeFileConfig(req.config.fileConfig).serverFileSizeLimit ??
          req.config.knowledgeBase.maxImportBytes,
      );
      await mkdir(directory, { recursive: true });
      const output = createWriteStream(destination, { flags: 'wx', mode: 0o600 });
      await pipeline(Readable.from(readBounded(body, maxBytes)), output, { signal });
      if (output.bytesWritten === 0) {
        throw new KnowledgeImportError('invalid');
      }
      Object.assign(req, {
        file_id: fileId,
        file: {
          fieldname: 'file',
          encoding: '7bit',
          originalname,
          mimetype: inferMimeType(originalname, contentType.split(';')[0].trim()),
          destination: directory,
          filename: fileId,
          path: destination,
          size: output.bytesWritten,
        },
        body: {
          file_id: fileId,
          endpoint: EModelEndpoint.agents,
          message_file: 'true',
          tool_resource: EToolResources.file_search,
        },
      });
      staged = true;
    } catch (error) {
      const code = error instanceof KnowledgeImportError ? error.issue : 'unavailable';
      if (!(error instanceof KnowledgeImportError)) {
        logError(getSafeErrorMetadata(error));
      }
      if (!res.destroyed) {
        let status = 502;
        if (code === 'too_large') status = 413;
        else if (code === 'invalid') status = 400;
        res.status(status).json({ code });
      }
    } finally {
      res.off('close', stop);
      if (!staged) {
        controller.abort();
        await unlink(destination).catch(() => undefined);
      }
      client?.destroy();
    }
    if (staged) {
      next();
    }
  };

  return { list, browse, stage };
}
