import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { pipelineInputSchema } from 'librechat-data-provider';
import { createAiManagementStorage } from './management';
import { createPipelineStorage } from './pipeline';

let server: MongoMemoryServer;
let storage: ReturnType<typeof createPipelineStorage>;
const owner = { ownerId: 'owner', tenantId: 'tenant-a' };
const input = () =>
  pipelineInputSchema.parse({
    name: 'V2T',
    description: 'Speech workflow',
    steps: [
      { id: randomUUID(), name: 'FFmpeg', kind: 'normalize', sampleRate: 16000, channels: 1 },
      { id: randomUUID(), name: 'Chunk', kind: 'chunk', seconds: 300, overlap: 0 },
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

it('persists ordered, editable workflows across repository instances', async () => {
  const value = input();
  const created = await storage.save(owner, value);
  if (!created.ok) throw new Error('Expected creation');
  expect((await createPipelineStorage(mongoose).list(owner, 0, 20)).items).toEqual([created.value]);
  const updated = await storage.save(
    owner,
    { ...value, steps: [...value.steps].reverse() },
    created.value,
  );
  expect(updated).toMatchObject({
    ok: true,
    value: { revision: 2, steps: [...value.steps].reverse() },
  });
  expect(await storage.save(owner, value, created.value)).toEqual({
    ok: false,
    code: 'PIPELINE_CONFLICT',
  });
  expect(await storage.remove(owner, created.value.id, 1)).toBe(false);
  expect(await storage.remove(owner, created.value.id, 2)).toBe(true);
});
it('isolates all reads and mutations by creator and tenant', async () => {
  const value = input();
  const created = await storage.save(owner, value);
  if (!created.ok) throw new Error('Expected creation');
  for (const other of [
    { ...owner, ownerId: 'other' },
    { ...owner, tenantId: 'tenant-b' },
    { ownerId: owner.ownerId },
  ]) {
    expect((await storage.list(other, 0, 20)).total).toBe(0);
    expect(await storage.save(other, value, created.value)).toEqual({
      ok: false,
      code: 'PIPELINE_CONFLICT',
    });
    expect(await storage.remove(other, created.value.id, 1)).toBe(false);
    await storage.eraseForUser(other);
  }
  expect((await storage.list(owner, 0, 20)).total).toBe(1);
});
it('includes pipeline definitions in account erasure without deleting another tenant', async () => {
  await storage.save(owner, input());
  const other = { ...owner, tenantId: 'tenant-b' };
  await storage.save(other, input());
  await createAiManagementStorage(mongoose).eraseForUser(owner);
  expect((await storage.list(owner, 0, 20)).total).toBe(0);
  expect((await storage.list(other, 0, 20)).total).toBe(1);
});
it('pages deterministically and does not hide database errors as empty records', async () => {
  await storage.save(owner, input());
  await storage.save(owner, input());
  const first = await storage.list(owner, 0, 1);
  const second = await storage.list(owner, 1, 1);
  expect(first.total).toBe(2);
  expect(first.items[0].id).not.toBe(second.items[0].id);
  const spy = jest
    .spyOn(mongoose.models.AiPipeline, 'countDocuments')
    .mockRejectedValueOnce(new Error('database unavailable'));
  await expect(storage.list(owner, 0, 20)).rejects.toThrow('database unavailable');
  spy.mockRestore();
});
