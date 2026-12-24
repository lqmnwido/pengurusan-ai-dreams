import { Schema } from 'mongoose';
import { randomUUID } from 'node:crypto';
import type {
  Dataset,
  DatasetInput,
  DatasetFilters,
  DatasetOrganization,
  ManagementPage,
  SavedTest,
  SavedTestInput,
  SavedTestSummary,
} from 'librechat-data-provider';
import type { Model } from 'mongoose';
import type { ManagementScope } from './scope';
import { tenantSafeBulkWrite } from '~/utils/tenantBulkWrite';
import { createApiServiceMethods } from './service';
import { createPipelineStorage } from './pipeline';

export type { ManagementScope } from './scope';
export type DatasetWriteResult =
  | { ok: true; value: Dataset }
  | { ok: false; code: 'DATASET_CONFLICT' | 'DATASET_FILES_UNAVAILABLE' };
export interface AiManagementStorage {
  eraseForUser(scope: ManagementScope): Promise<void>;
  listDatasets(
    scope: ManagementScope,
    offset: number,
    limit: number,
    filters?: DatasetFilters,
  ): Promise<ManagementPage<Dataset>>;
  getDatasetOrganization(scope: ManagementScope): Promise<DatasetOrganization>;
  createDatasetFolder(scope: ManagementScope, path: string): Promise<void>;
  /** Returns false for a nonempty path; deleting an absent empty path is idempotent. */
  deleteDatasetFolder(scope: ManagementScope, path: string): Promise<boolean>;
  saveDataset(
    scope: ManagementScope,
    input: DatasetInput,
    current?: { id: string; revision: number },
  ): Promise<DatasetWriteResult>;
  deleteDataset(scope: ManagementScope, id: string, revision: number): Promise<boolean>;
  listTests(
    scope: ManagementScope,
    offset: number,
    limit: number,
  ): Promise<ManagementPage<SavedTestSummary>>;
  getTest(scope: ManagementScope, id: string): Promise<SavedTest | null>;
  saveTest(scope: ManagementScope, input: SavedTestInput): Promise<SavedTest>;
  deleteTest(scope: ManagementScope, id: string): Promise<boolean>;
}
interface StoredDataset extends DatasetInput, ManagementScope {
  id: string;
  revision: number;
  createdAt: Date;
  updatedAt: Date;
}
interface StoredTest extends SavedTestInput, ManagementScope {
  createdAt: Date;
}
const owner = (scope: ManagementScope) => ({
  ownerId: scope.ownerId,
  tenantId: scope.tenantId ?? null,
});
function dataset(record: StoredDataset): Dataset {
  return {
    id: record.id,
    name: record.name,
    description: record.description,
    tags: record.tags,
    fileIds: record.fileIds,
    folder: record.folder ?? '',
    category: record.category ?? '',
    revision: record.revision,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}
function summary(record: Omit<StoredTest, 'prompt' | 'output'>): SavedTestSummary {
  return {
    id: record.id,
    title: record.title,
    configuration: record.configuration,
    elapsedMs: record.elapsedMs,
    ...(record.tokens != null ? { tokens: record.tokens } : {}),
    createdAt: record.createdAt.toISOString(),
  };
}
function test(record: StoredTest): SavedTest {
  return { ...summary(record), prompt: record.prompt, output: record.output };
}

export function createAiManagementStorage(
  mongoose: typeof import('mongoose'),
): AiManagementStorage {
  const datasetSchema = new Schema<StoredDataset>(
    {
      id: { type: String, required: true, unique: true },
      ownerId: { type: String, required: true },
      tenantId: { type: String, default: null },
      name: { type: String, required: true },
      description: { type: String, default: '' },
      tags: { type: [String], default: [] },
      fileIds: { type: [String], default: [] },
      revision: { type: Number, required: true },
      folder: { type: String, default: '' },
      category: { type: String, default: '' },
    },
    { timestamps: true },
  );
  datasetSchema.index({ tenantId: 1, ownerId: 1, createdAt: -1, id: -1 });
  datasetSchema.index({ tenantId: 1, ownerId: 1, folder: 1, createdAt: -1, id: -1 });
  const folderSchema = new Schema<ManagementScope & { path: string }>({
    ownerId: { type: String, required: true },
    tenantId: { type: String, default: null },
    path: { type: String, required: true },
  });
  folderSchema.index({ tenantId: 1, ownerId: 1, path: 1 }, { unique: true });
  const FolderModel: Model<ManagementScope & { path: string }> =
    mongoose.models.AiDatasetFolder ?? mongoose.model('AiDatasetFolder', folderSchema);
  const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const testSchema = new Schema<StoredTest>(
    {
      id: { type: String, required: true },
      ownerId: { type: String, required: true },
      tenantId: { type: String, default: null },
      title: { type: String, required: true },
      prompt: { type: String, required: true },
      output: { type: String, required: true },
      elapsedMs: { type: Number, required: true },
      tokens: Number,
      configuration: {
        type: new Schema(
          {
            endpoint: String,
            model: String,
            agentId: String,
            agentName: String,
            parameters: {
              type: new Schema(
                {
                  temperature: Number,
                  top_p: Number,
                  max_tokens: Number,
                  frequency_penalty: Number,
                  presence_penalty: Number,
                  stop: [String],
                },
                { _id: false },
              ),
              required: true,
            },
          },
          { _id: false },
        ),
        required: true,
      },
    },
    { timestamps: { createdAt: true, updatedAt: false } },
  );
  testSchema.index({ tenantId: 1, ownerId: 1, createdAt: -1, id: -1 });
  testSchema.index({ tenantId: 1, ownerId: 1, id: 1 }, { unique: true });
  const DatasetModel: Model<StoredDataset> =
    mongoose.models.AiDataset ?? mongoose.model('AiDataset', datasetSchema);
  const TestModel: Model<StoredTest> =
    mongoose.models.AiSavedTest ?? mongoose.model('AiSavedTest', testSchema);
  async function ensureFolder(scope: ManagementScope, path: string): Promise<void> {
    await FolderModel.init();
    const segments = path.split('/');
    await tenantSafeBulkWrite(
      FolderModel,
      segments.map((_segment, index) => {
        const parent = segments.slice(0, index + 1).join('/');
        return {
          updateOne: {
            filter: { ...owner(scope), path: parent },
            update: { $setOnInsert: { ...owner(scope), path: parent } },
            upsert: true,
          },
        };
      }),
    );
  }
  return {
    async eraseForUser(scope) {
      await Promise.all([
        DatasetModel.deleteMany(owner(scope)),
        TestModel.deleteMany(owner(scope)),
        FolderModel.deleteMany(owner(scope)),
        createPipelineStorage(mongoose).eraseForUser(scope),
        createApiServiceMethods(mongoose).eraseApiServicesForUser({
          ownerId: scope.ownerId,
          tenantId: scope.tenantId ?? undefined,
        }),
      ]);
    },
    async listDatasets(scope, offset, limit, filters = {}) {
      const filter = {
        ...owner(scope),
        ...(filters.folder === '' ? { folder: { $in: ['', null] } } : {}),
        ...(filters.folder ? { folder: new RegExp(`^${escaped(filters.folder)}(?:/|$)`) } : {}),
        ...(filters.category ? { category: filters.category } : {}),
        ...(filters.q
          ? {
              $or: ['name', 'description', 'tags'].map((field) => ({
                [field]: new RegExp(escaped(filters.q!), 'i'),
              })),
            }
          : {}),
      };
      const [records, total] = await Promise.all([
        DatasetModel.find(filter).sort({ createdAt: -1, id: -1 }).skip(offset).limit(limit).lean(),
        DatasetModel.countDocuments(filter),
      ]);
      return { items: records.map(dataset), total, offset, limit };
    },
    async getDatasetOrganization(scope) {
      const [groups, emptyFolders] = await Promise.all([
        DatasetModel.aggregate<{ _id: { folder: string; category: string }; count: number }>([
          { $match: owner(scope) },
          {
            $group: {
              _id: {
                folder: { $ifNull: ['$folder', ''] },
                category: { $ifNull: ['$category', ''] },
              },
              count: { $sum: 1 },
            },
          },
        ]),
        FolderModel.find(owner(scope)).select('path -_id').lean(),
      ]);
      const folders = new Map<string, number>();
      const categories = new Map<string, number>();
      const addPath = (path: string, count: number) => {
        const segments = path.split('/');
        for (let index = 1; index <= segments.length; index++) {
          const parent = segments.slice(0, index).join('/');
          if (parent) folders.set(parent, (folders.get(parent) ?? 0) + count);
        }
      };
      let total = 0;
      let unfiled = 0;
      for (const group of groups) {
        total += group.count;
        if (!group._id.folder) unfiled += group.count;
        else addPath(group._id.folder, group.count);
        if (group._id.category)
          categories.set(
            group._id.category,
            (categories.get(group._id.category) ?? 0) + group.count,
          );
      }
      for (const folder of emptyFolders) addPath(folder.path, 0);
      return {
        total,
        unfiled,
        folders: [...folders]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([path, count]) => ({ path, count })),
        categories: [...categories]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([name, count]) => ({ name, count })),
      };
    },
    createDatasetFolder: ensureFolder,
    async deleteDatasetFolder(scope, path) {
      const prefix = new RegExp(`^${escaped(path)}(?:/|$)`);
      const children = new RegExp(`^${escaped(path)}/`);
      const [record, child] = await Promise.all([
        DatasetModel.exists({ ...owner(scope), folder: prefix }),
        FolderModel.exists({ ...owner(scope), path: children }),
      ]);
      if (record || child) return false;
      await FolderModel.deleteOne({ ...owner(scope), path });
      return true;
    },
    async saveDataset(scope, input, current) {
      if (input.fileIds.length) {
        const files = await mongoose.models.File.find({
          user: scope.ownerId,
          tenantId: scope.tenantId ?? null,
          file_id: { $in: input.fileIds },
          embedded: true,
          context: 'message_attachment',
          'storageOperations.deletionPending': { $ne: true },
          'storageOperations.deleting': { $exists: false },
        })
          .select('file_id')
          .lean<{ file_id: string }[]>();
        if (new Set(files.map((file) => file.file_id)).size !== input.fileIds.length) {
          return { ok: false, code: 'DATASET_FILES_UNAVAILABLE' };
        }
      }
      // Keep assigned paths even after their last dataset is moved or removed.
      if (input.folder) await ensureFolder(scope, input.folder);
      if (!current) {
        const record = await DatasetModel.create({
          ...owner(scope),
          ...input,
          id: randomUUID(),
          revision: 1,
        });
        return { ok: true, value: dataset(record.toObject()) };
      }
      const record = await DatasetModel.findOneAndUpdate(
        { ...owner(scope), id: current.id, revision: current.revision },
        { $set: input, $inc: { revision: 1 } },
        { new: true, runValidators: true },
      ).lean();
      return record
        ? { ok: true, value: dataset(record) }
        : { ok: false, code: 'DATASET_CONFLICT' };
    },
    async deleteDataset(scope, id, revision) {
      const result = await DatasetModel.deleteOne({ ...owner(scope), id, revision });
      return result.deletedCount === 1;
    },
    async listTests(scope, offset, limit) {
      const filter = owner(scope);
      const [records, total] = await Promise.all([
        TestModel.find(filter)
          .select('-prompt -output')
          .sort({ createdAt: -1, id: -1 })
          .skip(offset)
          .limit(limit)
          .lean(),
        TestModel.countDocuments(filter),
      ]);
      return { items: records.map(summary), total, offset, limit };
    },
    async getTest(scope, id) {
      const record = await TestModel.findOne({ ...owner(scope), id }).lean();
      return record ? test(record) : null;
    },
    async saveTest(scope, input) {
      await TestModel.init();
      const record = await TestModel.findOneAndUpdate(
        { ...owner(scope), id: input.id },
        { $setOnInsert: { ...owner(scope), ...input } },
        { upsert: true, new: true, runValidators: true },
      ).lean();
      if (!record) throw new Error('Saved test write returned no record');
      return test(record);
    },
    async deleteTest(scope, id) {
      const result = await TestModel.deleteOne({ ...owner(scope), id });
      return result.deletedCount === 1;
    },
  };
}
