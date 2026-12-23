import os from 'node:os';
import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { S3Client } from '@aws-sdk/client-s3';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { knowledgeBaseSchema } from 'librechat-data-provider';
import type { ServerRequest } from '~/types';
import { createKnowledgeHandlers, createKnowledgeBucketReader } from './knowledge';

let uploads: string;

beforeEach(async () => {
  uploads = await mkdtemp(path.join(os.tmpdir(), 'lc-knowledge-test-'));
});

afterEach(async () => {
  jest.restoreAllMocks();
  await rm(uploads, { recursive: true, force: true });
});

function createServer(role = 'ADMIN', fileSearch = true, maxImportBytes = 1000) {
  const config = knowledgeBaseSchema.parse({
    enabled: true,
    maxImportBytes,
    sources: [
      {
        id: 'archive',
        name: 'Archive API',
        kind: 'api',
        roles: ['ADMIN'],
        baseUrl: 'https://archive.example.test/documents',
        authorizationEnv: 'ARCHIVE_AUTH',
      },
      {
        id: 'objects',
        name: 'Records MinIO',
        kind: 'minio',
        roles: ['ADMIN'],
        endpoint: 'http://127.0.0.1:9000',
        accessKeyIdEnv: 'S3_KEY',
        secretAccessKeyEnv: 'S3_SECRET',
        buckets: ['records', 'policies'],
      },
    ],
  });
  const handlers = createKnowledgeHandlers({
    configured: () => true,
    readBucket: createKnowledgeBucketReader(() => 'test-secret'),
    canUseFileSearch: async () => fileSearch,
    getSecret: () => 'test-secret',
    logError: jest.fn(),
  });
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, {
      user: { id: 'user', role },
      config: { knowledgeBase: config, paths: { uploads } },
    });
    next();
  });
  app.get('/objects', (req, res, next) => handlers.browse(req as ServerRequest, res, next));
  app.get('/sources', (req, res, next) => handlers.list(req as ServerRequest, res, next));
  app.post(
    '/import',
    (req, res, next) => handlers.stage(req as ServerRequest, res, next),
    async (req, res) => {
      const file = req.file;
      if (!file) {
        res.sendStatus(500);
        return;
      }
      res.json({
        body: req.body,
        name: file.originalname,
        content: await readFile(file.path, 'utf8'),
      });
    },
  );
  return request(app);
}

it('lists only allowed source identifiers and never returns credentials or endpoint URLs', async () => {
  const admin = await createServer().get('/sources').expect(200);
  expect(admin.body).toEqual([
    { id: 'archive', name: 'Archive API', kind: 'api' },
    { id: 'objects', name: 'Records MinIO', kind: 'minio', buckets: ['records', 'policies'] },
  ]);
  await createServer('USER').get('/sources').expect(200, []);
  await createServer('ADMIN', false).get('/sources').expect(403);
});

it('stages an API document for the regular File Search upload handler', async () => {
  const fetch = jest
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(
      new Response('company policy', { headers: { 'content-type': 'text/plain' } }),
    );
  const result = await createServer()
    .post('/import')
    .send({ sourceId: 'archive', path: 'handbook/policy.txt' })
    .expect(200);
  expect(fetch.mock.calls[0][0].toString()).toEqual(
    'https://archive.example.test/documents/handbook/policy.txt',
  );
  expect(fetch.mock.calls[0][1]).toMatchObject({
    redirect: 'error',
    headers: { Authorization: 'test-secret' },
  });
  expect(result.body).toMatchObject({
    name: 'policy.txt',
    content: 'company policy',
    body: { endpoint: 'agents', message_file: 'true', tool_resource: 'file_search' },
  });
});

it('rejects traversal, denied roles, and buckets outside the configured list before download', async () => {
  const fetch = jest.spyOn(globalThis, 'fetch');
  const s3 = jest.spyOn(S3Client.prototype, 'send');
  await createServer()
    .post('/import')
    .send({ sourceId: 'archive', path: '../private.txt' })
    .expect(400);
  await createServer('USER')
    .post('/import')
    .send({ sourceId: 'archive', path: 'public.txt' })
    .expect(403);
  await createServer()
    .post('/import')
    .send({ sourceId: 'objects', bucket: 'private', path: 'file.txt' })
    .expect(403);
  expect(fetch).not.toHaveBeenCalled();
  expect(s3).not.toHaveBeenCalled();
});

it('imports an object from the selected allowed MinIO bucket', async () => {
  const object = new Response('record text');
  const s3 = jest.spyOn(S3Client.prototype, 'send').mockImplementation(async () => ({
    Body: { transformToWebStream: () => object.body },
    ContentType: 'text/plain',
  }));
  const result = await createServer()
    .post('/import')
    .send({ sourceId: 'objects', bucket: 'policies', path: 'folder/file.txt' })
    .expect(200);
  expect(s3.mock.calls[0][0]).toMatchObject({
    input: { Bucket: 'policies', Key: 'folder/file.txt' },
  });
  expect(result.body).toMatchObject({ name: 'file.txt', content: 'record text' });
});

it('rejects a response that exceeds the byte limit while streaming', async () => {
  jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('too many bytes'));
  const response = await createServer('ADMIN', true, 3)
    .post('/import')
    .send({ sourceId: 'archive', path: 'policy.txt' })
    .expect(413, { code: 'too_large' });
  expect(response.body).toEqual({ code: 'too_large' });
});

it('browses allowed buckets with bounded pages, folders and continuation tokens', async () => {
  const s3 = jest.spyOn(S3Client.prototype, 'send').mockImplementation(async () => ({
    Contents: [
      { Key: 'policies/', Size: 0 },
      {
        Key: 'policies/annual report.pdf',
        Size: 4096,
        LastModified: new Date('2026-12-24T00:00:00Z'),
        ETag: 'private-etag',
      },
    ],
    CommonPrefixes: [{ Prefix: 'policies/archive/' }],
    IsTruncated: true,
    NextContinuationToken: 'next+page=',
  }));
  const response = await createServer()
    .get('/objects')
    .query({
      sourceId: 'objects',
      bucket: 'records',
      prefix: 'policies/',
      cursor: 'previous+page=',
    })
    .expect(200);
  expect(response.body).toEqual({
    folders: ['policies/archive/'],
    objects: [
      { key: 'policies/annual report.pdf', size: 4096, modified: '2026-12-24T00:00:00.000Z' },
    ],
    nextCursor: 'next+page=',
  });
  expect(s3.mock.calls[0][0]).toMatchObject({
    input: {
      Bucket: 'records',
      Prefix: 'policies/',
      Delimiter: '/',
      MaxKeys: 100,
      ContinuationToken: 'previous+page=',
    },
  });
  expect(response.headers['cache-control']).toBe('no-store');
  expect(response.text).not.toMatch(/test-secret|private-etag|127\.0\.0\.1/);
});

it('denies unknown sources, disallowed buckets and roles before contacting storage', async () => {
  const s3 = jest.spyOn(S3Client.prototype, 'send');
  for (const sourceId of ['unknown', 'archive']) {
    await createServer().get('/objects').query({ sourceId, bucket: 'records' }).expect(403);
  }
  await createServer()
    .get('/objects')
    .query({ sourceId: 'objects', bucket: 'private' })
    .expect(403);
  await createServer('USER')
    .get('/objects')
    .query({ sourceId: 'objects', bucket: 'records' })
    .expect(403);
  await createServer('ADMIN', false)
    .get('/objects')
    .query({ sourceId: 'objects', bucket: 'records' })
    .expect(403);
  expect(s3).not.toHaveBeenCalled();
});

it('distinguishes an empty bucket from a storage failure and redacts provider diagnostics', async () => {
  const s3 = jest.spyOn(S3Client.prototype, 'send').mockImplementation(async () => ({}));
  await createServer()
    .get('/objects')
    .query({ sourceId: 'objects', bucket: 'records' })
    .expect(200, { folders: [], objects: [] });
  s3.mockImplementation(async () => {
    throw new Error('secret-key=private-storage-password');
  });
  const response = await createServer()
    .get('/objects')
    .query({ sourceId: 'objects', bucket: 'records' })
    .expect(502, { code: 'KNOWLEDGE_BUCKET_UNAVAILABLE' });
  expect(response.text).not.toContain('private-storage-password');
});

it('validates browse parameters before sending a storage request', async () => {
  const s3 = jest.spyOn(S3Client.prototype, 'send');
  await createServer().get('/objects').expect(400);
  await createServer()
    .get('/objects')
    .query({ sourceId: 'objects', bucket: 'records', prefix: 'a'.repeat(1025) })
    .expect(400);
  expect(s3).not.toHaveBeenCalled();
});
