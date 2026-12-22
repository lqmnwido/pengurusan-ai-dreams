import { Schema } from 'mongoose';
import { randomUUID } from 'node:crypto';
import type {
  Dataset,
  DatasetInput,
  ManagementPage,
  SavedTest,
  SavedTestInput,
  SavedTestSummary,
} from 'librechat-data-provider';
import type { Model } from 'mongoose';

export interface ManagementScope {
  ownerId: string;
  tenantId?: string | null;
}
export type DatasetWriteResult =
  | { ok: true; value: Dataset }
  | { ok: false; code: 'DATASET_CONFLICT' | 'DATASET_FILES_UNAVAILABLE' };
export interface AiManagementStorage {
  eraseForUser(scope: ManagementScope): Promise<void>;
  listDatasets(
    scope: ManagementScope,
    offset: number,
    limit: number,
  ): Promise<ManagementPage<Dataset>>;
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
    },
    { timestamps: true },
  );
  datasetSchema.index({ tenantId: 1, ownerId: 1, createdAt: -1, id: -1 });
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
  return {
    async eraseForUser(scope) {
      await Promise.all([
        DatasetModel.deleteMany(owner(scope)),
        TestModel.deleteMany(owner(scope)),
      ]);
    },
    async listDatasets(scope, offset, limit) {
      const filter = owner(scope);
      const [records, total] = await Promise.all([
        DatasetModel.find(filter).sort({ createdAt: -1, id: -1 }).skip(offset).limit(limit).lean(),
        DatasetModel.countDocuments(filter),
      ]);
      return { items: records.map(dataset), total, offset, limit };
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
