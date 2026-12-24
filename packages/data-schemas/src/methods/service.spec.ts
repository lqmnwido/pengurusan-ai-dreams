import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import type { ApiServiceDraft } from 'librechat-data-provider';
import { createApiServiceMethods } from './service';

let server: MongoMemoryServer;
let storage: ReturnType<typeof createApiServiceMethods>;
const owner = { ownerId: 'owner', tenantId: 'tenant-a' };
const draft: ApiServiceDraft = {
  name: 'Translate',
  agentId: 'agent_example',
  method: 'POST',
  slug: 'translate',
};
beforeAll(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri());
  storage = createApiServiceMethods(mongoose);
  await mongoose.models.ApiService.init();
});
afterAll(async () => {
  await mongoose.disconnect();
  await server.stop();
});
beforeEach(async () => {
  await mongoose.models.ApiService.deleteMany({});
});
it('persists drafts and never exposes them for invocation before publication', async () => {
  const id = randomUUID();
  expect(await storage.saveApiService(owner, id, 0, draft)).toMatchObject({
    ok: true,
    value: { id, revision: 1, published: null },
  });
  expect(await storage.findPublishedApiService(owner.tenantId, 'POST', 'translate')).toBeNull();
  const reopened = createApiServiceMethods(mongoose);
  expect(await reopened.listApiServices(owner)).toHaveLength(1);
  expect(await storage.listApiServices({ ...owner, ownerId: 'other' })).toEqual([]);
  expect(await storage.listApiServices({ ...owner, tenantId: 'tenant-b' })).toEqual([]);
});
it('keeps a published route stable while editing and switches it only on publish', async () => {
  const id = randomUUID();
  await storage.saveApiService(owner, id, 0, draft);
  await storage.publishApiService(owner, id, 1, true);
  const changed = { ...draft, slug: 'summarize', agentId: 'agent_other', method: 'GET' as const };
  await storage.saveApiService(owner, id, 2, changed);
  expect(await storage.findPublishedApiService(owner.tenantId, 'POST', 'translate')).toEqual(draft);
  expect(await storage.findPublishedApiService(owner.tenantId, 'GET', 'summarize')).toBeNull();
  expect(await storage.saveApiService({ ...owner, ownerId: 'other' }, id, 3, draft)).toEqual({
    ok: false,
    code: 'conflict',
  });
  expect(await storage.publishApiService(owner, id, 2, true)).toEqual({
    ok: false,
    code: 'conflict',
  });
  await storage.publishApiService(owner, id, 3, true);
  expect(await storage.findPublishedApiService(owner.tenantId, 'POST', 'translate')).toBeNull();
  expect(await storage.findPublishedApiService(owner.tenantId, 'GET', 'summarize')).toEqual(
    changed,
  );
  await storage.publishApiService(owner, id, 4, false);
  expect(await storage.findPublishedApiService(owner.tenantId, 'GET', 'summarize')).toBeNull();
});
it('reserves draft and active routes atomically per tenant without collisions', async () => {
  const results = await Promise.all([
    storage.saveApiService(owner, randomUUID(), 0, draft),
    storage.saveApiService({ ...owner, ownerId: 'other' }, randomUUID(), 0, draft),
  ]);
  expect(results.filter((r) => r.ok)).toHaveLength(1);
  expect(results.filter((r) => !r.ok)).toHaveLength(1);
  expect(
    await storage.saveApiService({ ...owner, tenantId: 'tenant-b' }, randomUUID(), 0, draft),
  ).toMatchObject({ ok: true });
  expect(
    await storage.saveApiService(owner, randomUUID(), 0, { ...draft, method: 'GET' }),
  ).toMatchObject({ ok: true });
});
it('does not hide database failures as absence', async () => {
  const spy = jest.spyOn(mongoose.models.ApiService, 'findOne').mockImplementationOnce(() => {
    throw new Error('database failed');
  });
  await expect(
    storage.findPublishedApiService(owner.tenantId, 'POST', 'translate'),
  ).rejects.toThrow('database failed');
  spy.mockRestore();
});

it('scopes draft deletion to the owner and tenant', async () => {
  const id = randomUUID();
  await storage.saveApiService(owner, id, 0, draft);
  for (const other of [
    { ...owner, ownerId: 'other' },
    { ...owner, tenantId: 'other' },
  ]) {
    expect(await storage.getApiService(other, id, 1)).toBeNull();
    expect(await storage.deleteApiService(other, id, 1)).toBe(false);
  }
  expect(await storage.deleteApiService(owner, id, 1)).toBe(true);
});
