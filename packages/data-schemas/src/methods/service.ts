import { Schema } from 'mongoose';
import { apiServiceSchema } from 'librechat-data-provider';
import type { ApiService, ApiServiceDraft } from 'librechat-data-provider';
import type { Model } from 'mongoose';
import type { ApiServiceResultMethods } from './results';
import { createApiServiceResultMethods } from './results';

export type ServiceScope = { ownerId: string; tenantId?: string };
export type ServiceWriteResult = { ok: true; value: ApiService } | { ok: false; code: 'conflict' };
export interface ApiServiceMethods extends ApiServiceResultMethods {
  eraseApiServicesForUser(scope: ServiceScope): Promise<void>;
  findPublishedApiServiceEntry(
    tenantId: string | undefined,
    method: string,
    slug: string,
  ): Promise<{ id: string; published: ApiServiceDraft } | null>;
  getApiServiceAgentIdentity(
    tenantId: string | undefined,
    agentId: string,
  ): Promise<{ resourceId: string } | null>;
  getApiService(scope: ServiceScope, id: string, revision: number): Promise<ApiService | null>;
  deleteApiService(scope: ServiceScope, id: string, revision: number): Promise<boolean>;
  listApiServices(scope: ServiceScope): Promise<ApiService[]>;
  saveApiService(
    scope: ServiceScope,
    id: string,
    revision: number,
    draft: ApiServiceDraft,
  ): Promise<ServiceWriteResult>;
  publishApiService(
    scope: ServiceScope,
    id: string,
    revision: number,
    publish: boolean,
    loaded?: ApiService,
  ): Promise<ServiceWriteResult>;
  findPublishedApiService(
    tenantId: string | undefined,
    method: string,
    slug: string,
  ): Promise<ApiServiceDraft | null>;
}
interface StoredService extends ApiService {
  ownerId: string;
  tenantId: string | null;
  routes: string[];
}
const draftFields = {
  name: { type: String, required: true },
  agentId: { type: String, required: true },
  method: { type: String, enum: ['GET', 'POST'], required: true },
  slug: { type: String, required: true },
  contract: { type: Schema.Types.Mixed, default: undefined },
  crud: { type: Boolean, default: undefined },
};
export function createApiServiceMethods(mongoose: typeof import('mongoose')): ApiServiceMethods {
  const schema = new Schema<StoredService>(
    {
      id: { type: String, required: true, unique: true },
      ownerId: { type: String, required: true },
      tenantId: { type: String, default: null },
      revision: { type: Number, required: true },
      draft: { type: new Schema(draftFields, { _id: false }), required: true },
      published: { type: new Schema(draftFields, { _id: false }), default: null },
      routes: { type: [String], required: true },
    },
    { timestamps: true },
  );
  schema.index({ tenantId: 1, routes: 1 }, { unique: true });
  const Service: Model<StoredService> =
    mongoose.models.ApiService ?? mongoose.model<StoredService>('ApiService', schema);
  const routesFor = (draft: ApiServiceDraft) =>
    (draft.crud ? ['GET', 'POST', 'PUT', 'DELETE'] : [draft.method]).map(
      (method) => `${method}:${draft.slug}`,
    );
  const results = createApiServiceResultMethods(mongoose);
  async function findPublishedApiServiceEntry(
    tenantId: string | undefined,
    method: string,
    slug: string,
  ) {
    const record = await Service.findOne({
      tenantId: tenantId ?? null,
      'published.slug': slug,
      $or: [{ 'published.crud': true }, { 'published.method': method }],
    }).lean<StoredService>();
    return record?.published ? { id: record.id, published: record.published } : null;
  }
  const filter = (scope: ServiceScope) => ({
    ownerId: scope.ownerId,
    tenantId: scope.tenantId ?? null,
  });
  const conflict = (): ServiceWriteResult => ({ ok: false, code: 'conflict' });
  const duplicate = (error: object): boolean => 'code' in error && error.code === 11000;
  return {
    ...results,
    findPublishedApiServiceEntry,
    async eraseApiServicesForUser(scope) {
      const records = await Service.find(filter(scope)).select('id').lean();
      await results.eraseApiServiceResults(
        scope.ownerId,
        scope.tenantId,
        records.map((record) => record.id),
      );
      await Service.deleteMany(filter(scope));
    },
    async getApiServiceAgentIdentity(tenantId, agentId) {
      const agent = await mongoose.models.Agent.findOne({ id: agentId, tenantId: tenantId ?? null })
        .select('_id')
        .lean<{ _id: { toString(): string } }>();
      return agent ? { resourceId: agent._id.toString() } : null;
    },
    async getApiService(scope, id, revision) {
      const record = await Service.findOne({ ...filter(scope), id, revision }).lean();
      return record ? apiServiceSchema.parse(record) : null;
    },
    async deleteApiService(scope, id, revision) {
      const removed =
        (await Service.deleteOne({ ...filter(scope), id, revision, published: null }))
          .deletedCount === 1;
      if (removed)
        await mongoose.models.ApiServiceResult.deleteMany({
          serviceId: id,
          tenantId: scope.tenantId ?? null,
        });
      return removed;
    },
    async listApiServices(scope) {
      const records = await Service.find(filter(scope)).sort({ createdAt: -1 }).lean();
      return records.map((record) => apiServiceSchema.parse(record));
    },
    async saveApiService(scope, id, revision, draft) {
      try {
        await Service.init();
        if (revision === 0) {
          const record = await Service.create({
            ...filter(scope),
            id,
            revision: 1,
            draft,
            published: null,
            routes: routesFor(draft),
          });
          return { ok: true, value: apiServiceSchema.parse(record.toObject()) };
        }
        const current = await Service.findOne({
          ...filter(scope),
          id,
          revision,
        }).lean<StoredService>();
        if (!current) return conflict();
        const routes = [
          ...new Set([
            ...routesFor(draft),
            ...(current.published ? routesFor(current.published) : []),
          ]),
        ];
        const record = await Service.findOneAndUpdate(
          { ...filter(scope), id, revision },
          { $set: { draft, routes }, $inc: { revision: 1 } },
          { new: true },
        ).lean();
        return record ? { ok: true, value: apiServiceSchema.parse(record) } : conflict();
      } catch (error) {
        if (error instanceof Error && duplicate(error)) return conflict();
        throw error;
      }
    },
    async publishApiService(scope, id, revision, publish, loaded) {
      const current =
        loaded ??
        (await Service.findOne({
          ...filter(scope),
          id,
          revision,
        }).lean<StoredService>());
      if (!current || current.id !== id || current.revision !== revision) return conflict();
      const record = await Service.findOneAndUpdate(
        { ...filter(scope), id, revision },
        {
          $set: { published: publish ? current.draft : null, routes: routesFor(current.draft) },
          $inc: { revision: 1 },
        },
        { new: true },
      ).lean();
      return record ? { ok: true, value: apiServiceSchema.parse(record) } : conflict();
    },
    async findPublishedApiService(tenantId, method, slug) {
      return (await findPublishedApiServiceEntry(tenantId, method, slug))?.published ?? null;
    },
  };
}
