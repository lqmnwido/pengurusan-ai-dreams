import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApiServiceMethods } from '@librechat/data-schemas';
import { createApiServiceHandlers } from './http';

let server: MongoMemoryServer;
let storage: ReturnType<typeof createApiServiceMethods>;
const owner = { ownerId: 'creator', tenantId: 'tenant-a' };
const contract = { input: { nama: '' }, output: [{ jawapan: '' }] };
let allowed = true;
let output = '[{"jawapan":"Hello"}]';
let serviceId: string;
function app() {
  const instance = express();
  instance.use(express.json());
  instance.use((req, _res, next) => {
    Object.assign(req, {
      user: {
        id: req.headers['x-user'] ?? 'caller',
        tenantId: req.headers['x-tenant'] ?? 'tenant-a',
      },
      config: { interfaceConfig: { apiServices: true }, apiServices: { pageSize: 1 } },
    });
    next();
  });
  const handlers = createApiServiceHandlers({ storage, checkAgentPermission: async () => allowed });
  instance.all(
    ['/agents/:slug', '/agents/:slug/:recordId'],
    handlers.enabled,
    handlers.prepare,
    (_req, res, next) => {
      if (!allowed) {
        res.status(403).json({ code: 'AGENT_FORBIDDEN' });
        return;
      }
      next();
    },
    handlers.results,
    (_req, res) => {
      res.json({ choices: [{ message: { content: output } }] });
    },
  );
  return instance;
}
beforeAll(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri());
  storage = createApiServiceMethods(mongoose);
});
beforeEach(async () => {
  await Promise.all([
    mongoose.models.ApiService.deleteMany({}),
    mongoose.models.ApiServiceResult.deleteMany({}),
  ]);
  serviceId = randomUUID();
  allowed = true;
  output = '[{"jawapan":"Hello"}]';
  await storage.saveApiService(owner, serviceId, 0, {
    name: 'People',
    slug: 'people',
    method: 'POST',
    agentId: 'agent_people',
    crud: true,
    contract,
  });
  await storage.publishApiService(owner, serviceId, 1, true);
});
afterAll(async () => {
  await mongoose.disconnect();
  await server.stop();
});
it('creates, lists, reads, updates and deletes a generated record with revision protection', async () => {
  const api = app();
  const created = await request(api).post('/agents/people').send({ nama: 'Ali' }).expect(201);
  expect(created.body).toMatchObject({
    revision: 1,
    input: { nama: 'Ali' },
    output: [{ jawapan: 'Hello' }],
  });
  expect(created.body).not.toHaveProperty('ownerId');
  const id: string = created.body.id;
  expect((await request(api).get('/agents/people').expect(200)).body).toMatchObject({
    total: 1,
    limit: 1,
    items: [{ id }],
  });
  expect(
    (
      await request(api)
        .get('/agents/people/' + id)
        .expect(200)
    ).body,
  ).toEqual(created.body);
  const update = { revision: 1, input: { nama: 'Ali' }, output: [{ jawapan: 'Updated' }] };
  const updated = await request(api)
    .put('/agents/people/' + id)
    .send(update)
    .expect(200);
  expect(updated.body).toMatchObject({ revision: 2, output: update.output });
  await request(api)
    .put('/agents/people/' + id)
    .send(update)
    .expect(409);
  await request(api)
    .delete('/agents/people/' + id + '?revision=1')
    .expect(409);
  await request(api)
    .delete('/agents/people/' + id + '?revision=2')
    .expect(204);
  await request(api)
    .get('/agents/people/' + id)
    .expect(404);
});
it('isolates records by caller and tenant and preserves authorization checks', async () => {
  const api = app();
  const created = await request(api).post('/agents/people').send({ nama: 'Ali' }).expect(201);
  const id: string = created.body.id;
  expect(
    (await request(api).get('/agents/people').set('x-user', 'other').expect(200)).body.items,
  ).toEqual([]);
  await request(api)
    .get('/agents/people/' + id)
    .set('x-user', 'other')
    .expect(404);
  await request(api)
    .put('/agents/people/' + id)
    .set('x-user', 'other')
    .send({ revision: 1, input: { nama: 'Ali' }, output: contract.output })
    .expect(409);
  await request(api)
    .get('/agents/people/' + id)
    .set('x-tenant', 'tenant-b')
    .expect(404);
  allowed = false;
  await request(api)
    .get('/agents/people/' + id)
    .expect(403);
});
it('rejects invalid inputs and model output without creating records', async () => {
  const api = app();
  await request(api).post('/agents/people').send({ wrong: 'Ali' }).expect(400);
  output = 'private invalid model output';
  const invalid = await request(api).post('/agents/people').send({ nama: 'Ali' }).expect(502);
  expect(invalid.body).toEqual({ code: 'API_SERVICE_OUTPUT_INVALID' });
  expect((await request(api).get('/agents/people').expect(200)).body.total).toBe(0);
});
it('reserves the complete verb set and removes generated data during erasure', async () => {
  const conflict = await storage.saveApiService(owner, randomUUID(), 0, {
    name: 'Conflict',
    slug: 'people',
    method: 'GET',
    agentId: 'agent_people',
  });
  expect(conflict.ok).toBe(false);
  const created = await request(app()).post('/agents/people').send({ nama: 'Ali' }).expect(201);
  await storage.eraseApiServicesForUser({ ownerId: 'caller', tenantId: owner.tenantId });
  expect(
    await storage.getApiServiceResult(
      { ownerId: 'caller', tenantId: owner.tenantId, serviceId },
      created.body.id,
    ),
  ).toBeNull();
});

it('deletes records belonging to callers when their service is deleted', async () => {
  const created = await request(app()).post('/agents/people').send({ nama: 'Ali' }).expect(201);
  await storage.publishApiService(owner, serviceId, 2, false);
  expect(await storage.deleteApiService(owner, serviceId, 3)).toBe(true);
  expect(
    await storage.getApiServiceResult(
      { ownerId: 'caller', tenantId: owner.tenantId, serviceId },
      created.body.id,
    ),
  ).toBeNull();
});

it('returns a safe non-success response when result persistence fails', async () => {
  const spy = jest
    .spyOn(storage, 'createApiServiceResult')
    .mockRejectedValueOnce(new Error('private database credential'));
  try {
    const response = await request(app()).post('/agents/people').send({ nama: 'Ali' }).expect(503);
    expect(response.body).toEqual({ code: 'API_SERVICE_UNAVAILABLE' });
    expect(JSON.stringify(response.body)).not.toContain('credential');
  } finally {
    spy.mockRestore();
  }
});
