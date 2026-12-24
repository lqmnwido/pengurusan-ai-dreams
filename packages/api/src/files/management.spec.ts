import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createAiManagementStorage } from '@librechat/data-schemas';
import { FileSources, knowledgeBaseSchema } from 'librechat-data-provider';
import type { AppConfig } from '@librechat/data-schemas';
import { createDatasetRouter, createSavedTestRouter } from './management';

let server: MongoMemoryServer;
let storage: ReturnType<typeof createAiManagementStorage>;
const user = new mongoose.Types.ObjectId().toString();
const config: AppConfig = {
  config: {},
  fileStrategy: FileSources.local,
  imageOutputType: 'png',
  knowledgeBase: knowledgeBaseSchema.parse({ enabled: true, maxDatasetFiles: 1 }),
};
function app(settings: AppConfig = config) {
  const instance = express();
  instance.use(express.json());
  instance.use((req, _res, next) => {
    if (req.headers['x-user'] !== 'anonymous')
      req.user = {
        id: req.headers['x-user'] ?? user,
        tenantId: req.headers['x-tenant'] ?? 'tenant-a',
      };
    Object.assign(req, { config: settings });
    next();
  });
  instance.use('/datasets', createDatasetRouter(storage));
  instance.use('/tests', createSavedTestRouter(storage));
  return instance;
}
const dataset = { name: 'Policies', description: 'Department policies', tags: ['HR'], fileIds: [] };
const testResult = () => ({
  id: randomUUID(),
  title: 'Question',
  prompt: 'private input',
  output: 'private response',
  elapsedMs: 10,
  configuration: { endpoint: 'ollama', model: 'demo', parameters: { temperature: 0 } },
});
beforeAll(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri());
  storage = createAiManagementStorage(mongoose);
  await Promise.all([mongoose.models.AiDataset.init(), mongoose.models.AiSavedTest.init()]);
});
beforeEach(async () => {
  await Promise.all([
    mongoose.models.AiDataset.deleteMany({}),
    mongoose.models.AiSavedTest.deleteMany({}),
    mongoose.models.AiDatasetFolder.deleteMany({}),
  ]);
});
afterAll(async () => {
  await mongoose.disconnect();
  await server.stop();
});
it('persists a dataset lifecycle, rejects stale edits, and scopes the list', async () => {
  const api = app();
  const created = await request(api).post('/datasets').send(dataset).expect(201);
  expect((await request(api).get('/datasets').expect(200)).body.items[0].name).toBe('Policies');
  expect(
    (await request(api).get('/datasets').set('x-tenant', 'tenant-b').expect(200)).body.total,
  ).toBe(0);
  await request(api)
    .put(`/datasets/${created.body.id}`)
    .send({ ...dataset, name: 'Updated', revision: 1 })
    .expect(200);
  expect(
    (
      await request(api)
        .put(`/datasets/${created.body.id}`)
        .send({ ...dataset, revision: 1 })
        .expect(409)
    ).body.code,
  ).toBe('DATASET_CONFLICT');
  await request(api).delete(`/datasets/${created.body.id}?revision=2`).expect(204);
});
it('validates documents, identifiers, offsets, revisions and extra fields before writing', async () => {
  const api = app();
  for (const body of [
    { ...dataset, ownerId: 'other' },
    { ...dataset, name: '' },
    { ...dataset, fileIds: ['a', 'a'] },
    { ...dataset, revision: 1 },
  ]) {
    await request(api).post('/datasets').send(body).expect(400);
  }
  expect(
    (
      await request(api)
        .post('/datasets')
        .send({ ...dataset, fileIds: ['a', 'b'] })
        .expect(400)
    ).body.code,
  ).toBe('DATASET_TOO_MANY_FILES');
  await request(api).get('/datasets?offset=-1').expect(400);
  await request(api)
    .put('/datasets/not-a-uuid')
    .send({ ...dataset, revision: 1 })
    .expect(400);
  await request(api).delete(`/datasets/${randomUUID()}?revision=0`).expect(400);
});
it('requires identity and honors feature disablement', async () => {
  const denied = await request(app()).get('/datasets').set('x-user', 'anonymous').expect(401);
  expect(denied.body.code).toBe('AI_MANAGEMENT_UNAUTHENTICATED');
  await request(app({ ...config, knowledgeBase: knowledgeBaseSchema.parse({ enabled: false }) }))
    .get('/datasets')
    .expect(403);
  await request(
    app({ ...config, config: { endpoints: { playground: { historyEnabled: false } } } }),
  )
    .get('/tests')
    .expect(403);
});
it('saves, reopens, lists and deletes private test results without leaking bodies into summaries', async () => {
  const api = app();
  const input = testResult();
  await request(api).post('/tests').send(input).expect(201);
  await request(api).post('/tests').send(input).expect(201);
  const list = await request(api).get('/tests').expect(200);
  expect(list.headers['cache-control']).toBe('no-store');
  expect(list.body.total).toBe(1);
  expect(JSON.stringify(list.body)).not.toContain('private');
  expect((await request(api).get(`/tests/${input.id}`).expect(200)).body).toMatchObject(input);
  await request(api).get(`/tests/${input.id}`).set('x-user', 'other').expect(404);
  await request(api).delete(`/tests/${input.id}`).set('x-tenant', 'other').expect(404);
  await request(api).delete(`/tests/${input.id}`).expect(204);
  await request(api).get(`/tests/${input.id}`).expect(404);
});
it('bounds saved text and sanitizes operational failures', async () => {
  const api = app({ ...config, config: { endpoints: { playground: { maxSavedPromptChars: 4 } } } });
  await request(api).post('/tests').send(testResult()).expect(413);
  const failure = jest
    .spyOn(storage, 'listTests')
    .mockRejectedValueOnce(new Error('password=secret provider payload'));
  const response = await request(app()).get('/tests').expect(503);
  expect(response.body).toEqual({ code: 'AI_MANAGEMENT_UNAVAILABLE' });
  expect(JSON.stringify(response.body)).not.toContain('secret');
  failure.mockRestore();
});

it('creates folders and filters saved categories and nested paths without crossing scope', async () => {
  const api = app();
  await request(api).post('/datasets/folders').send({ path: 'Finance/Empty' }).expect(201);
  await request(api)
    .post('/datasets')
    .send({ ...dataset, folder: 'Finance/Policies', category: 'Governance' })
    .expect(201);
  const organization = (await request(api).get('/datasets/organization').expect(200)).body;
  expect(organization.folders).toEqual(
    expect.arrayContaining([
      { path: 'Finance/Empty', count: 0 },
      { path: 'Finance/Policies', count: 1 },
    ]),
  );
  expect(
    (
      await request(api)
        .get('/datasets')
        .query({ folder: 'Finance', category: 'Governance', q: 'policies' })
        .expect(200)
    ).body.total,
  ).toBe(1);
  expect(
    (await request(api).get('/datasets/organization').set('x-tenant', 'other').expect(200)).body
      .total,
  ).toBe(0);
  await request(api).delete('/datasets/folders').query({ path: 'Finance' }).expect(409);
  await request(api).delete('/datasets/folders').query({ path: 'Finance/Empty' }).expect(204);
  await request(api).post('/datasets/folders').send({ path: '../private' }).expect(400);
  await request(api)
    .post('/datasets')
    .send({ ...dataset, folder: 'A//B' })
    .expect(400);
  await request(api).get('/datasets').query({ folder: 'A/../B' }).expect(400);
  await request(api)
    .post('/datasets/folders')
    .set('x-user', 'anonymous')
    .send({ path: 'Private' })
    .expect(401);
});
