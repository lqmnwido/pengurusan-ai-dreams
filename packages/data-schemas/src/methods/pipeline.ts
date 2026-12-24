import { Schema } from 'mongoose';
import { randomUUID } from 'node:crypto';
import type {
  PipelineModel,
  Pipeline,
  PipelineInput,
  ManagementPage,
} from 'librechat-data-provider';
import type { Model } from 'mongoose';
import type { ManagementScope } from './scope';

export type PipelineWriteResult =
  | { ok: true; value: Pipeline }
  | { ok: false; code: 'PIPELINE_CONFLICT' };
export interface PipelineStorage {
  get(scope: ManagementScope, id: string): Promise<Pipeline | null>;
  list(scope: ManagementScope, offset: number, limit: number): Promise<ManagementPage<Pipeline>>;
  save(
    scope: ManagementScope,
    input: PipelineInput,
    current?: { id: string; revision: number },
  ): Promise<PipelineWriteResult>;
  remove(scope: ManagementScope, id: string, revision: number): Promise<boolean>;
  eraseForUser(scope: ManagementScope): Promise<void>;
}
interface StoredPipeline extends PipelineInput, ManagementScope {
  model?: PipelineModel | null;
  tools?: string[];
  id: string;
  revision: number;
  createdAt: Date;
  updatedAt: Date;
}
const owner = (scope: ManagementScope) => ({
  ownerId: scope.ownerId,
  tenantId: scope.tenantId ?? null,
});
function plain(record: StoredPipeline): Pipeline {
  // Older records stored one shared configuration, sometimes with no steps.
  let steps = record.steps;
  if (record.model || record.tools?.length) {
    const configuration = { model: record.model ?? null, tools: record.tools ?? [] };
    steps = steps.length
      ? steps.map((step) => ({ configuration, ...step }))
      : [
          {
            id: record.id,
            name: record.name.slice(0, 120),
            kind: 'model',
            instructions: '',
            configuration,
          },
        ];
  }
  return {
    id: record.id,
    name: record.name,
    description: record.description,
    steps,
    revision: record.revision,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}
export function createPipelineStorage(mongoose: typeof import('mongoose')): PipelineStorage {
  const schema = new Schema<StoredPipeline>(
    {
      id: { type: String, required: true, unique: true },
      ownerId: { type: String, required: true },
      tenantId: { type: String, default: null },
      name: { type: String, required: true },
      description: { type: String, default: '' },
      model: {
        type: new Schema({ provider: String, model: String }, { _id: false }),
        default: null,
      },
      tools: { type: [String], default: [] },
      // The shared discriminated-union schema validates each step before persistence.
      steps: { type: Schema.Types.Mixed, required: true },
      revision: { type: Number, required: true },
    },
    { timestamps: true },
  );
  schema.index({ tenantId: 1, ownerId: 1, updatedAt: -1, id: -1 });
  const model: Model<StoredPipeline> =
    mongoose.models.AiPipeline ?? mongoose.model('AiPipeline', schema);
  return {
    async get(scope, id) {
      const record = await model.findOne({ ...owner(scope), id }).lean();
      return record ? plain(record) : null;
    },
    async list(scope, offset, limit) {
      const [rows, total] = await Promise.all([
        model.find(owner(scope)).sort({ updatedAt: -1, id: -1 }).skip(offset).limit(limit).lean(),
        model.countDocuments(owner(scope)),
      ]);
      return { items: rows.map(plain), total, offset, limit };
    },
    async save(scope, input, current) {
      if (!current) {
        return {
          ok: true,
          value: plain(
            (
              await model.create({ ...owner(scope), ...input, id: randomUUID(), revision: 1 })
            ).toObject(),
          ),
        };
      }
      const row = await model
        .findOneAndUpdate(
          { ...owner(scope), ...current },
          { $set: input, $unset: { model: 1, tools: 1 }, $inc: { revision: 1 } },
          { new: true },
        )
        .lean();
      return row ? { ok: true, value: plain(row) } : { ok: false, code: 'PIPELINE_CONFLICT' };
    },
    async remove(scope, id, revision) {
      return (await model.deleteOne({ ...owner(scope), id, revision })).deletedCount === 1;
    },
    async eraseForUser(scope) {
      await model.deleteMany(owner(scope));
    },
  };
}
