import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { FileContext, FileSources } from 'librechat-data-provider';
import { createAiManagementStorage } from './management';
import fileSchema from '~/schema/file';

let server: MongoMemoryServer;
let storage: ReturnType<typeof createAiManagementStorage>;
const user = new mongoose.Types.ObjectId();
const owner = { ownerId: user.toString(), tenantId: 'tenant-a' };
const input = {
  name: 'Policies',
  description: 'Current policies',
  tags: ['HR'],
  fileIds: [] as string[],
};
const savedInput = () => ({
  id: randomUUID(),
  title: 'Policy question',
  prompt: 'Question',
  output: 'Answer',
  elapsedMs: 24,
  tokens: 7,
  configuration: { endpoint: 'ollama', model: 'demo', parameters: { temperature: 0.2 } },
});

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri());
  mongoose.model('File', fileSchema);
  storage = createAiManagementStorage(mongoose);
  await Promise.all([mongoose.models.AiDataset.init(), mongoose.models.AiSavedTest.init()]);
});
beforeEach(async () => {
  await Promise.all(
    ['AiDataset', 'AiSavedTest', 'AiDatasetFolder', 'File'].map((name) =>
      mongoose.models[name].deleteMany({}),
    ),
  );
});
afterAll(async () => {
  await mongoose.disconnect();
  await server.stop();
});
it('creates durable datasets and isolates reads, updates and deletes by owner and tenant', async () => {
  const created = await storage.saveDataset(owner, input);
  if (!created.ok) throw new Error('creation failed');
  expect((await createAiManagementStorage(mongoose).listDatasets(owner, 0, 20)).items[0]).toEqual(
    created.value,
  );
  for (const other of [
    { ...owner, ownerId: new mongoose.Types.ObjectId().toString() },
    { ...owner, tenantId: 'tenant-b' },
  ]) {
    expect((await storage.listDatasets(other, 0, 20)).total).toBe(0);
    expect(await storage.saveDataset(other, input, created.value)).toEqual({
      ok: false,
      code: 'DATASET_CONFLICT',
    });
    expect(await storage.deleteDataset(other, created.value.id, 1)).toBe(false);
  }
});
it('rejects foreign or unindexed files, supports replacements, and prevents stale overwrites', async () => {
  const file = {
    user,
    tenantId: owner.tenantId,
    file_id: 'old',
    filename: 'policy.pdf',
    filepath: '/policy.pdf',
    type: 'application/pdf',
    bytes: 10,
    source: FileSources.local,
    context: FileContext.message_attachment,
    embedded: true,
  };
  await mongoose.models.File.create([
    file,
    { ...file, file_id: 'new' },
    { ...file, file_id: 'unindexed', embedded: false },
    { ...file, file_id: 'foreign', user: new mongoose.Types.ObjectId() },
  ]);
  for (const id of ['foreign', 'unindexed', 'missing']) {
    expect(await storage.saveDataset(owner, { ...input, fileIds: [id] })).toEqual({
      ok: false,
      code: 'DATASET_FILES_UNAVAILABLE',
    });
  }
  const created = await storage.saveDataset(owner, { ...input, fileIds: ['old'] });
  if (!created.ok) throw new Error('creation failed');
  const updated = await storage.saveDataset(
    owner,
    { ...input, name: 'Updated', fileIds: ['new'] },
    created.value,
  );
  expect(updated).toMatchObject({
    ok: true,
    value: { name: 'Updated', fileIds: ['new'], revision: 2 },
  });
  expect(await storage.saveDataset(owner, input, created.value)).toEqual({
    ok: false,
    code: 'DATASET_CONFLICT',
  });
  expect(await storage.deleteDataset(owner, created.value.id, 1)).toBe(false);
  expect(await storage.deleteDataset(owner, created.value.id, 2)).toBe(true);
  expect(await mongoose.models.File.countDocuments()).toBe(4);
});
it('saves immutable test snapshots idempotently and pages summaries without the private text', async () => {
  const value = savedInput();
  const saved = await storage.saveTest(owner, value);
  expect(saved).toMatchObject(value);
  expect(await storage.saveTest(owner, { ...value, output: 'changed' })).toEqual(saved);
  await storage.saveTest(owner, savedInput());
  const page = await storage.listTests(owner, 0, 1);
  expect(page.total).toBe(2);
  expect(page.items).toHaveLength(1);
  expect(page.items[0]).not.toHaveProperty('prompt');
  expect(page.items[0]).not.toHaveProperty('output');
  expect((await storage.listTests(owner, 1, 1)).items[0].id).not.toBe(page.items[0].id);
  expect(await storage.getTest(owner, value.id)).toEqual(saved);
});
it('protects saved test details and deletion across users and tenants', async () => {
  const saved = await storage.saveTest(owner, savedInput());
  for (const other of [
    { ...owner, ownerId: 'other' },
    { ...owner, tenantId: 'tenant-b' },
  ]) {
    expect(await storage.getTest(other, saved.id)).toBeNull();
    expect((await storage.listTests(other, 0, 20)).items).toEqual([]);
    expect(await storage.deleteTest(other, saved.id)).toBe(false);
  }
  expect(await storage.deleteTest(owner, saved.id)).toBe(true);
  expect(await storage.getTest(owner, saved.id)).toBeNull();
});
it('does not hide operational read failures as an empty result', async () => {
  const failure = jest
    .spyOn(mongoose.models.AiSavedTest, 'countDocuments')
    .mockRejectedValueOnce(new Error('database offline'));
  await expect(storage.listTests(owner, 0, 20)).rejects.toThrow('database offline');
  failure.mockRestore();
});

it('erases only the departing user and tenant management records', async () => {
  await storage.saveDataset(owner, input);
  await storage.saveTest(owner, savedInput());
  const other = { ...owner, tenantId: 'tenant-b' };
  await storage.saveDataset(other, input);
  await storage.saveTest(other, savedInput());
  await storage.eraseForUser(owner);
  expect((await storage.listDatasets(owner, 0, 20)).total).toBe(0);
  expect((await storage.listTests(owner, 0, 20)).total).toBe(0);
  expect((await storage.listDatasets(other, 0, 20)).total).toBe(1);
  expect((await storage.listTests(other, 0, 20)).total).toBe(1);
});

it('keeps concurrent save retries idempotent and permits the same client ID in another owner scope', async () => {
  const input = savedInput();
  const responses = await Promise.all(
    Array.from({ length: 4 }, () => storage.saveTest(owner, input)),
  );
  expect(new Set(responses.map((record) => record.id)).size).toBe(1);
  expect((await storage.listTests(owner, 0, 20)).total).toBe(1);
  const other = { ...owner, ownerId: 'another-owner' };
  expect(
    await storage.saveTest(other, { ...input, output: 'Other private response' }),
  ).toMatchObject({ id: input.id, output: 'Other private response' });
  expect((await storage.getTest(owner, input.id))?.output).toBe(input.output);
});

it('persists empty folders and nested dataset categories across storage instances', async () => {
  await storage.createDatasetFolder(owner, 'Finance/Empty');
  await storage.saveDataset(owner, {
    ...input,
    folder: 'Finance/Policies',
    category: 'Governance',
  });
  await storage.saveDataset(owner, {
    ...input,
    name: 'Other',
    folder: 'Other',
    category: 'Operations',
  });
  const fresh = createAiManagementStorage(mongoose);
  expect(await fresh.getDatasetOrganization(owner)).toEqual({
    total: 2,
    unfiled: 0,
    folders: [
      { path: 'Finance', count: 1 },
      { path: 'Finance/Empty', count: 0 },
      { path: 'Finance/Policies', count: 1 },
      { path: 'Other', count: 1 },
    ],
    categories: [
      { name: 'Governance', count: 1 },
      { name: 'Operations', count: 1 },
    ],
  });
  expect(
    (
      await fresh.listDatasets(owner, 0, 20, {
        folder: 'Finance',
        category: 'Governance',
        q: 'policies',
      })
    ).total,
  ).toBe(1);
  expect((await fresh.listDatasets(owner, 0, 20, { folder: 'Fin' })).total).toBe(0);
  expect((await fresh.listDatasets(owner, 0, 20, { q: '.*' })).total).toBe(0);
  expect(await storage.deleteDatasetFolder(owner, 'Finance')).toBe(false);
  expect(await storage.deleteDatasetFolder(owner, 'Finance/Empty')).toBe(true);
});
it('isolates folders and categories by owner and tenant and erases only the selected owner', async () => {
  const other = { ...owner, tenantId: 'tenant-b' };
  await storage.createDatasetFolder(owner, 'Private');
  await storage.createDatasetFolder(other, 'Other');
  await storage.saveDataset(owner, { ...input, folder: 'Private', category: 'Secret' });
  expect(await storage.getDatasetOrganization(other)).toEqual({
    total: 0,
    unfiled: 0,
    folders: [{ path: 'Other', count: 0 }],
    categories: [],
  });
  await storage.eraseForUser(owner);
  expect(await storage.getDatasetOrganization(owner)).toEqual({
    total: 0,
    unfiled: 0,
    folders: [],
    categories: [],
  });
  expect((await storage.getDatasetOrganization(other)).folders).toEqual([
    { path: 'Other', count: 0 },
  ]);
});
it('keeps organization metadata when an older client updates a dataset without the new fields', async () => {
  const created = await storage.saveDataset(owner, {
    ...input,
    folder: 'Finance',
    category: 'Policies',
  });
  if (!created.ok) throw new Error('creation failed');
  const updated = await storage.saveDataset(owner, { ...input, name: 'Revised' }, created.value);
  expect(updated).toMatchObject({ ok: true, value: { folder: 'Finance', category: 'Policies' } });
});

it('keeps folders entered directly on datasets after the last dataset is deleted', async () => {
  const created = await storage.saveDataset(owner, { ...input, folder: 'Direct/Nested' });
  if (!created.ok) throw new Error('creation failed');
  expect(await storage.deleteDataset(owner, created.value.id, created.value.revision)).toBe(true);
  expect((await storage.getDatasetOrganization(owner)).folders).toEqual([
    { path: 'Direct', count: 0 },
    { path: 'Direct/Nested', count: 0 },
  ]);
  expect(await storage.deleteDatasetFolder(owner, 'Direct')).toBe(false);
  expect(await storage.deleteDatasetFolder(owner, 'Direct/Nested')).toBe(true);
  expect(await storage.deleteDatasetFolder(owner, 'Direct')).toBe(true);
});
