import { Schema } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { apiServiceResultSchema } from 'librechat-data-provider';
import type { ApiServiceResult, ApiServiceResultScope } from 'librechat-data-provider';
import type { Model } from 'mongoose';

type ResultInput = Pick<ApiServiceResult, 'input' | 'output'>;
type StoredResult = Omit<ApiServiceResult, 'createdAt' | 'updatedAt'> & {
  ownerId: string;
  tenantId: string | null;
  serviceId: string;
  createdAt: Date;
  updatedAt: Date;
};
export interface ApiServiceResultMethods {
  listApiServiceResults(
    scope: ApiServiceResultScope,
    offset: number,
    limit: number,
  ): Promise<{ items: ApiServiceResult[]; offset: number; limit: number; total: number }>;
  getApiServiceResult(scope: ApiServiceResultScope, id: string): Promise<ApiServiceResult | null>;
  createApiServiceResult(
    scope: ApiServiceResultScope,
    input: ResultInput,
  ): Promise<ApiServiceResult>;
  updateApiServiceResult(
    scope: ApiServiceResultScope,
    id: string,
    revision: number,
    input: ResultInput,
  ): Promise<ApiServiceResult | null>;
  deleteApiServiceResult(
    scope: ApiServiceResultScope,
    id: string,
    revision: number,
  ): Promise<boolean>;
  eraseApiServiceResults(ownerId: string, tenantId?: string, serviceIds?: string[]): Promise<void>;
}
export function createApiServiceResultMethods(
  mongoose: typeof import('mongoose'),
): ApiServiceResultMethods {
  const schema = new Schema<StoredResult>(
    {
      id: { type: String, required: true, unique: true },
      revision: { type: Number, required: true },
      ownerId: { type: String, required: true },
      tenantId: { type: String, default: null },
      serviceId: { type: String, required: true },
      input: { type: Schema.Types.Mixed, required: true },
      output: { type: Schema.Types.Mixed, required: true },
    },
    { timestamps: true },
  );
  schema.index({ ownerId: 1, tenantId: 1, serviceId: 1, createdAt: -1, id: 1 });
  const Result: Model<StoredResult> =
    mongoose.models.ApiServiceResult ?? mongoose.model<StoredResult>('ApiServiceResult', schema);
  const filter = (scope: ApiServiceResultScope) => ({ ...scope, tenantId: scope.tenantId ?? null });
  const plain = (record: StoredResult): ApiServiceResult =>
    apiServiceResultSchema.parse({
      ...record,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    });
  return {
    async listApiServiceResults(scope, offset, limit) {
      const query = filter(scope);
      const [records, total] = await Promise.all([
        Result.find(query).sort({ createdAt: -1, id: 1 }).skip(offset).limit(limit).lean(),
        Result.countDocuments(query),
      ]);
      return { items: records.map(plain), total, offset, limit };
    },
    async getApiServiceResult(scope, id) {
      const record = await Result.findOne({ ...filter(scope), id }).lean();
      return record ? plain(record) : null;
    },
    async createApiServiceResult(scope, input) {
      const record = await Result.create({
        ...filter(scope),
        ...input,
        id: randomUUID(),
        revision: 1,
      });
      const service = await mongoose.models.ApiService.exists({
        id: scope.serviceId,
        tenantId: scope.tenantId ?? null,
      });
      if (!service) {
        await Result.deleteOne({ ...filter(scope), id: record.id });
        throw new Error('API service was removed before result persistence completed');
      }
      return plain(record.toObject());
    },
    async updateApiServiceResult(scope, id, revision, input) {
      const record = await Result.findOneAndUpdate(
        { ...filter(scope), id, revision },
        {
          $set: input,
          $inc: { revision: 1 },
        },
        { new: true },
      ).lean();
      return record ? plain(record) : null;
    },
    async deleteApiServiceResult(scope, id, revision) {
      return (await Result.deleteOne({ ...filter(scope), id, revision })).deletedCount === 1;
    },
    async eraseApiServiceResults(ownerId, tenantId, serviceIds = []) {
      await Result.deleteMany({
        tenantId: tenantId ?? null,
        $or: [{ ownerId }, { serviceId: { $in: serviceIds } }],
      });
    },
  };
}
