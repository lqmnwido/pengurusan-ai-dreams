import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createPipelineStorage } from '@librechat/data-schemas';
import { pipelinesConfigSchema } from 'librechat-data-provider';
import type { PipelineStorage } from '@librechat/data-schemas';
import { createPipelineRouter } from './routes';

let server: MongoMemoryServer;
let storage: PipelineStorage;
function app(settings = {}, repository = storage) {
  const instance = express();
  instance.use(express.json());
  instance.use((req, _res, next) => {
    if (req.headers['x-user'] !== 'anonymous')
      req.user = {
        id: req.headers['x-user'] ?? 'owner',
        tenantId: req.headers['x-tenant'] ?? 'tenant-a',
      };
    Object.assign(req, { config: { pipelines: pipelinesConfigSchema.parse(settings) } });
    next();
  });
  instance.use('/pipelines', createPipelineRouter(repository));
  return instance;
}
const input = () => ({
  name: 'V2T',
  description: '',
  steps: [
    { id: randomUUID(), kind: 'normalize', name: 'FFmpeg', sampleRate: 16000, channels: 1 },
    { id: randomUUID(), kind: 'chunk', name: 'Chunking', seconds: 300, overlap: 0 },
    { id: randomUUID(), kind: 'transcribe', name: 'Transcribe', model: '', language: 'auto' },
    { id: randomUUID(), kind: 'diarize', name: 'Diarize', model: '', speakers: 0 },
  ],
});
beforeAll(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri());
  storage = createPipelineStorage(mongoose);
  await mongoose.models.AiPipeline.init();
});
beforeEach(async () => {
  await mongoose.models.AiPipeline.deleteMany({});
});
afterAll(async () => {
  await mongoose.disconnect();
  await server.stop();
});

it('preserves separate models and tools across steps', async () => {
  const api = app();
  const value = {
    ...input(),
    steps: ['first', 'second'].map((name) => ({
      id: randomUUID(),
      kind: 'model',
      name,
      description: `Purpose of ${name}`,
      instructions: '',
      configuration: { model: { provider: 'Test', model: name }, tools: [name] },
    })),
  };
  await request(app({ maxTools: 0 }))
    .post('/pipelines')
    .send(value)
    .expect(400);
  await request(api).post('/pipelines').send(value).expect(201);
  const page = await request(api).get('/pipelines').expect(200);
  expect(page.body.items).toMatchObject([value]);
});

it('saves the V2T sequence, edits steps and rejects conflicting writes and deletes', async () => {
  const api = app();
  const value = input();
  const created = await request(api).post('/pipelines').send(value).expect(201);
  expect(created.body.steps).toEqual(value.steps);
  const page = await request(api).get('/pipelines').expect(200);
  expect(page.body).toMatchObject({ total: 1, maxSteps: 20 });
  await request(api)
    .put(`/pipelines/${created.body.id}`)
    .send({ ...value, name: 'Revised', revision: 1 })
    .expect(200);
  await request(api)
    .put(`/pipelines/${created.body.id}`)
    .send({ ...value, revision: 1 })
    .expect(409);
  await request(api).delete(`/pipelines/${created.body.id}?revision=1`).expect(409);
  await request(api).delete(`/pipelines/${created.body.id}?revision=2`).expect(204);
});
it('requires an authenticated identity and enforces the operator toggle and step limit', async () => {
  await request(app()).get('/pipelines').set('x-user', 'anonymous').expect(401);
  await request(app({ enabled: false }))
    .get('/pipelines')
    .expect(403);
  await request(app({ maxSteps: 2 }))
    .post('/pipelines')
    .send(input())
    .expect(400);
  expect((await request(app({ pageSize: 1, maxSteps: 3 })).get('/pipelines')).body).toMatchObject({
    limit: 1,
    maxSteps: 3,
  });
});
it('rejects invalid stages, duplicate ids, overlap, injected ownership and arbitrary commands', async () => {
  const value = input();
  for (const invalid of [
    { ...value, ownerId: 'other' },
    { ...value, revision: 1 },
    { ...value, steps: [] },
    { ...value, model: null },
    { ...value, tools: [] },
    { ...value, steps: [value.steps[0], value.steps[0]] },
    { ...value, steps: [{ ...value.steps[1], overlap: 300 }] },
    { ...value, steps: [{ ...value.steps[0], command: 'ffmpeg' }] },
    {
      ...value,
      steps: [{ id: randomUUID(), name: 'Agent', kind: 'agent', agentId: '', instructions: '' }],
    },
  ])
    await request(app()).post('/pipelines').send(invalid).expect(400);
  await request(app()).get('/pipelines?offset=-1').expect(400);
  await request(app())
    .put('/pipelines/not-an-id')
    .send({ ...value, revision: 1 })
    .expect(400);
  await request(app()).delete('/pipelines/not-an-id?revision=1').expect(400);
  expect((await storage.list({ ownerId: 'owner', tenantId: 'tenant-a' }, 0, 20)).total).toBe(0);
});
it('scopes all persisted workflows to the authenticated user and tenant', async () => {
  const api = app();
  const value = input();
  const created = await request(api).post('/pipelines').send(value).expect(201);
  for (const [header, other] of [
    ['x-user', 'other'],
    ['x-tenant', 'tenant-b'],
  ]) {
    expect((await request(api).get('/pipelines').set(header, other).expect(200)).body.total).toBe(
      0,
    );
    await request(api)
      .put(`/pipelines/${created.body.id}`)
      .set(header, other)
      .send({ ...value, revision: 1 })
      .expect(409);
    await request(api)
      .delete(`/pipelines/${created.body.id}?revision=1`)
      .set(header, other)
      .expect(409);
  }
});
it('returns a safe non-success response without exposing failed database diagnostics', async () => {
  const spy = jest
    .spyOn(storage, 'list')
    .mockRejectedValueOnce(new Error('secret=private-token database query'));
  const response = await request(app()).get('/pipelines').expect(503);
  expect(response.body).toEqual({ code: 'PIPELINE_UNAVAILABLE' });
  expect(response.text).not.toContain('private-token');
  spy.mockRestore();
});
