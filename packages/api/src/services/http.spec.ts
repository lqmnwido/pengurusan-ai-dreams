import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import {
  PermissionBits,
  PrincipalType,
  ResourceType,
  getConfigDefaults,
} from 'librechat-data-provider';
import {
  createModels,
  loadDefaultInterface,
  createMethods,
  createApiServiceMethods,
  tenantStorage,
} from '@librechat/data-schemas';
import { createApiServiceHandlers } from './http';

let server: MongoMemoryServer;
let storage: ReturnType<typeof createApiServiceMethods>;
let db: ReturnType<typeof createMethods>;
let app: express.Express;
const userId = new mongoose.Types.ObjectId().toString();
const scope = { ownerId: userId, tenantId: 'tenant-a' };
const draft = {
  name: 'Translate',
  agentId: 'agent_example',
  slug: 'translate',
  method: 'POST' as const,
};
let permitted = true;
let enabled = true;
let authenticated = true;
beforeAll(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri());
  createModels(mongoose);
  db = createMethods(mongoose);
  storage = createApiServiceMethods(mongoose);
  await mongoose.models.ApiService.init();
  await tenantStorage.run({ tenantId: scope.tenantId, userId }, async () => {
    const agent = await db.createAgent({
      id: draft.agentId,
      model: 'fixture',
      provider: 'fixture',
      author: userId,
    });
    await db.grantPermission(
      PrincipalType.USER,
      userId,
      ResourceType.AGENT,
      agent._id,
      PermissionBits.VIEW,
      userId,
    );
  });
  const handlers = createApiServiceHandlers({
    storage,
    checkAgentPermission: async ({ resourceId }) =>
      permitted &&
      (await db.hasPermission(
        [{ principalType: PrincipalType.USER, principalId: new mongoose.Types.ObjectId(userId) }],
        ResourceType.AGENT,
        resourceId,
        PermissionBits.VIEW,
      )),
  });
  app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, {
      user: authenticated ? { id: userId, role: 'ADMIN', tenantId: scope.tenantId } : undefined,
      config: { interfaceConfig: { apiServices: enabled } },
    });
    tenantStorage.run({ tenantId: scope.tenantId, userId }, async () => next());
  });
  app.get('/services', handlers.enabled, handlers.list);
  app.put('/services/:id', handlers.enabled, handlers.save);
  app.delete('/services/:id', handlers.enabled, handlers.remove);
  app.post('/services/:id/publish', handlers.enabled, handlers.publish);
  app.post('/services/:id/unpublish', handlers.enabled, handlers.publish);
  app.get('/agents/:slug', handlers.match, handlers.enabled, handlers.prepare, (req, res) => {
    res.json(req.body);
  });
  app.post('/agents/:slug', handlers.match, handlers.enabled, handlers.prepare, (req, res) => {
    res.json(req.body);
  });
});
afterAll(async () => {
  await mongoose.disconnect();
  await server.stop();
});
beforeEach(async () => {
  await mongoose.models.ApiService.deleteMany({});
  permitted = true;
  enabled = true;
  authenticated = true;
});
it('saves drafts, publishes and unpublishes without exposing unsaved targets', async () => {
  const id = randomUUID();
  await request(app).put(`/services/${id}`).send({ revision: 0, draft }).expect(200);
  await request(app)
    .post('/agents/translate')
    .send({ messages: [{ role: 'user', content: 'hello' }] })
    .expect(404);
  await request(app).post(`/services/${id}/publish`).send({ revision: 1 }).expect(200);
  const response = await request(app)
    .post('/agents/translate')
    .send({ messages: [{ role: 'user', content: 'hello' }] })
    .expect(200);
  expect(response.body.model).toBe(draft.agentId);
  expect(response.headers['cache-control']).toBe('no-store');
  await request(app)
    .post('/agents/translate')
    .send({ model: 'agent_injected', messages: [{ role: 'user', content: 'hello' }] })
    .expect(400);
  await request(app).post(`/services/${id}/unpublish`).send({ revision: 2 }).expect(200);
  await request(app)
    .post('/agents/translate')
    .send({ messages: [{ role: 'user', content: 'hello' }] })
    .expect(404);
});
it('supports GET input and respects the published method', async () => {
  const id = randomUUID();
  await request(app)
    .put(`/services/${id}`)
    .send({ revision: 0, draft: { ...draft, method: 'GET' } })
    .expect(200);
  await request(app).post(`/services/${id}/publish`).send({ revision: 1 }).expect(200);
  const result = await request(app).get('/agents/translate').query({ input: 'hello' }).expect(200);
  expect(result.body).toEqual({
    model: draft.agentId,
    messages: [{ role: 'user', content: 'hello' }],
    stream: false,
  });
  await request(app).get('/agents/translate').expect(400);
  await request(app).post('/agents/translate').send({ messages: [] }).expect(404);
  await request(app).get('/agents/agent_example').expect(404);
});
it('denies missing users, revoked agent access and disabled deployments', async () => {
  authenticated = false;
  await request(app).put(`/services/${randomUUID()}`).send({ revision: 0, draft }).expect(401);
  authenticated = true;
  permitted = false;
  await request(app).put(`/services/${randomUUID()}`).send({ revision: 0, draft }).expect(403);
  permitted = true;
  const id = randomUUID();
  await request(app).put(`/services/${id}`).send({ revision: 0, draft }).expect(200);
  permitted = false;
  const denied = await request(app)
    .post(`/services/${id}/publish`)
    .send({ revision: 1 })
    .expect(403);
  expect(denied.body).toEqual({ code: 'API_SERVICE_AGENT_FORBIDDEN' });
  enabled = false;
  await request(app).get('/services').expect(403);
});
it('returns a non-success status and safe code when the store fails', async () => {
  const spy = jest
    .spyOn(storage, 'listApiServices')
    .mockRejectedValueOnce(new Error('private token secret'));
  const result = await request(app).get('/services').expect(503);
  expect(result.body).toEqual({ code: 'API_SERVICE_UNAVAILABLE' });
  expect(JSON.stringify(result.body)).not.toContain('secret');
  spy.mockRestore();
});

it('serves API Services enabled by the actual interface loader', async () => {
  const loaded = await loadDefaultInterface({
    config: { interface: { apiServices: true } },
    configDefaults: getConfigDefaults(),
  });
  enabled = loaded?.apiServices === true;
  const response = await request(app).get('/services');
  expect(response.status).toBe(200);
  expect(response.body).toEqual([]);
});

it('only removes the current unpublished revision and releases its route', async () => {
  const id = randomUUID();
  const path = '/services/' + id;
  await request(app).put(path).send({ revision: 0, draft }).expect(200);
  await request(app).delete(path).expect(400);
  await request(app)
    .post(path + '/publish')
    .send({ revision: 1 })
    .expect(200);
  await request(app)
    .delete(path + '?revision=2')
    .expect(409);
  await request(app)
    .post(path + '/unpublish')
    .send({ revision: 2 })
    .expect(200);
  await request(app)
    .delete(path + '?revision=1')
    .expect(409);
  await request(app)
    .delete(path + '?revision=3')
    .expect(204);
  expect(await storage.listApiServices(scope)).toEqual([]);
  await request(app)
    .put('/services/' + randomUUID())
    .send({ revision: 0, draft })
    .expect(200);
});

it('keeps the published route callable while saving draft changes and permits emergency unpublish after agent access is revoked', async () => {
  const id = randomUUID();
  await request(app).put(`/services/${id}`).send({ revision: 0, draft }).expect(200);
  await request(app).post(`/services/${id}/publish`).send({ revision: 1 }).expect(200);
  await request(app)
    .put(`/services/${id}`)
    .send({
      revision: 2,
      draft: { ...draft, slug: 'next-route', method: 'GET' },
    })
    .expect(200);
  const live = await request(app)
    .post('/agents/translate')
    .send({
      messages: [{ role: 'user', content: 'hello' }],
    })
    .expect(200);
  expect(live.body.model).toBe(draft.agentId);
  await request(app).get('/agents/next-route').query({ input: 'hello' }).expect(404);
  permitted = false;
  await request(app).post(`/services/${id}/publish`).send({ revision: 3 }).expect(403);
  await request(app).post(`/services/${id}/unpublish`).send({ revision: 3 }).expect(200);
  await request(app)
    .post('/agents/translate')
    .send({
      messages: [{ role: 'user', content: 'hello' }],
    })
    .expect(404);
});

it('persists input and output contracts independently for live and draft revisions', async () => {
  const id = randomUUID();
  const contract = { input: { nama: '' }, output: [{ jawapan: '' }] };
  await request(app)
    .put(`/services/${id}`)
    .send({ revision: 0, draft: { ...draft, contract } })
    .expect(200);
  await request(app).post(`/services/${id}/publish`).send({ revision: 1 }).expect(200);
  await request(app)
    .put(`/services/${id}`)
    .send({ revision: 2, draft: { ...draft, contract: { ...contract, output: [{ siapa: '' }] } } })
    .expect(200);
  const response = await request(app).get('/services').expect(200);
  expect(response.body[0].published.contract).toEqual(contract);
  expect(response.body[0].draft.contract.output).toEqual([{ siapa: '' }]);
});
