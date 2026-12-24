import { z } from 'zod';
import { logger } from '@librechat/data-schemas';
import {
  apiServiceWriteSchema,
  apiServiceRevisionSchema,
  apiServiceDraftSchema,
} from 'librechat-data-provider';
import type { ApiServiceMethods, ServiceScope, AppConfig } from '@librechat/data-schemas';
import type { NextFunction, Request, Response } from 'express';
import { getSafeErrorMetadata } from '~/utils/errors';
import { applyServiceContract } from './contracts';

type ServiceRequest = Request<Record<string, string>, unknown, unknown> & {
  config?: Pick<AppConfig, 'interfaceConfig'>;
};
const userSchema = z.object({
  id: z.string().min(1),
  role: z.string().optional(),
  tenantId: z
    .string()
    .nullish()
    .transform((value) => value ?? undefined),
});
function getUser(req: ServiceRequest) {
  const result = userSchema.safeParse(req.user);
  return result.success ? result.data : null;
}
interface ServiceDeps {
  storage: ApiServiceMethods;
  checkAgentPermission: (input: {
    userId: string;
    role?: string;
    resourceId: string;
  }) => Promise<boolean>;
}
const idSchema = z.string().uuid();
const inputSchema = z.string().trim().min(1);
const postSchema = z
  .object({
    messages: z
      .array(
        z.object({ role: z.enum(['user', 'assistant', 'system']), content: z.string() }).strict(),
      )
      .min(1),
    stream: z.boolean().optional(),
  })
  .strict();
function scope(req: ServiceRequest): ServiceScope | null {
  const user = getUser(req);
  return user ? { ownerId: user.id, tenantId: user.tenantId } : null;
}
function fail(res: Response, status: number, code: string): void {
  res.status(status).json({ code });
}
function unexpected(res: Response, error: unknown): void {
  logger.error('[apiServices] Operation failed', getSafeErrorMetadata(error));
  return fail(res, 503, 'API_SERVICE_UNAVAILABLE');
}
export interface ApiServiceHandlers {
  enabled(req: ServiceRequest, res: Response, next: NextFunction): void;
  match(req: ServiceRequest, res: Response, next: NextFunction): void;
  list(req: ServiceRequest, res: Response): Promise<void>;
  remove(req: ServiceRequest, res: Response): Promise<void>;
  save(req: ServiceRequest, res: Response): Promise<void>;
  publish(req: ServiceRequest, res: Response): Promise<void>;
  prepare(req: ServiceRequest, res: Response, next: NextFunction): Promise<void>;
}
export function createApiServiceHandlers(deps: ServiceDeps): ApiServiceHandlers {
  async function canUse(req: ServiceRequest, agentId: string) {
    const user = getUser(req);
    if (!user) return false;
    const agent = await deps.storage.getApiServiceAgentIdentity(user.tenantId, agentId);
    if (!agent) return false;
    return deps.checkAgentPermission({
      userId: user.id,
      role: user.role,
      resourceId: agent.resourceId,
    });
  }
  return {
    enabled(req: ServiceRequest, res: Response, next: NextFunction) {
      res.set('Cache-Control', 'no-store');
      if (req.config?.interfaceConfig?.apiServices !== true)
        return fail(res, 403, 'API_SERVICE_DISABLED');
      next();
    },
    match(req: ServiceRequest, _res: Response, next: NextFunction) {
      const parsed = apiServiceDraftSchema.shape.slug.safeParse(req.params.slug);
      if (!parsed.success) return next('router');
      next();
    },
    async list(req: ServiceRequest, res: Response) {
      const owner = scope(req);
      if (!owner) return fail(res, 401, 'API_SERVICE_FORBIDDEN');
      try {
        res.json(await deps.storage.listApiServices(owner));
      } catch (error) {
        return unexpected(res, error);
      }
    },
    async remove(req: ServiceRequest, res: Response) {
      const owner = scope(req);
      if (!owner) return fail(res, 401, 'API_SERVICE_FORBIDDEN');
      const id = idSchema.safeParse(req.params.id);
      const revision = z
        .string()
        .regex(/^[1-9]\d*$/)
        .transform(Number)
        .pipe(z.number().int().safe())
        .safeParse(req.query.revision);
      if (!id.success || !revision.success) return fail(res, 400, 'API_SERVICE_INVALID');
      try {
        if (!(await deps.storage.deleteApiService(owner, id.data, revision.data)))
          return fail(res, 409, 'API_SERVICE_CONFLICT');
        res.status(204).end();
      } catch (error) {
        return unexpected(res, error);
      }
    },
    async save(req: ServiceRequest, res: Response) {
      const owner = scope(req);
      const id = idSchema.safeParse(req.params.id);
      const input = apiServiceWriteSchema.safeParse(req.body);
      if (!owner) return fail(res, 401, 'API_SERVICE_FORBIDDEN');
      if (!id.success || !input.success) return fail(res, 400, 'API_SERVICE_INVALID');
      try {
        if (!(await canUse(req, input.data.draft.agentId)))
          return fail(res, 403, 'API_SERVICE_AGENT_FORBIDDEN');
        const result = await deps.storage.saveApiService(
          owner,
          id.data,
          input.data.revision,
          input.data.draft,
        );
        if (!result.ok) return fail(res, 409, 'API_SERVICE_CONFLICT');
        res.json(result.value);
      } catch (error) {
        return unexpected(res, error);
      }
    },
    async publish(req: ServiceRequest, res: Response) {
      const owner = scope(req);
      const input = apiServiceRevisionSchema.safeParse(req.body);
      const id = idSchema.safeParse(req.params.id);
      if (!owner) return fail(res, 401, 'API_SERVICE_FORBIDDEN');
      if (!input.success || !id.success) return fail(res, 400, 'API_SERVICE_INVALID');
      try {
        const current = await deps.storage.getApiService(owner, id.data, input.data.revision);
        if (!current || current.revision !== input.data.revision)
          return fail(res, 409, 'API_SERVICE_CONFLICT');
        const publish = req.path.toLowerCase().replace(/\/+$/, '').endsWith('/publish');
        if (publish && !(await canUse(req, current.draft.agentId)))
          return fail(res, 403, 'API_SERVICE_AGENT_FORBIDDEN');
        const result = await deps.storage.publishApiService(
          owner,
          id.data,
          input.data.revision,
          publish,
          current,
        );
        if (!result.ok) return fail(res, 409, 'API_SERVICE_CONFLICT');
        res.json(result.value);
      } catch (error) {
        return unexpected(res, error);
      }
    },
    async prepare(req: ServiceRequest, res: Response, next: NextFunction) {
      const user = getUser(req);
      if (!user) return fail(res, 401, 'API_SERVICE_FORBIDDEN');
      try {
        const published = await deps.storage.findPublishedApiService(
          user.tenantId,
          req.method,
          req.params.slug,
        );
        if (!published) return fail(res, 404, 'API_SERVICE_NOT_FOUND');
        if (applyServiceContract(req, res, published)) {
          if (!res.headersSent) {
            res.set('Cache-Control', 'no-store');
            next();
          }
          return;
        }
        if (req.method === 'GET') {
          const input = inputSchema.safeParse(req.query.input);
          if (!input.success) return fail(res, 400, 'API_SERVICE_INPUT_REQUIRED');
          req.body = {
            model: published.agentId,
            messages: [{ role: 'user', content: input.data }],
            stream: false,
          };
        } else {
          const input = postSchema.safeParse(req.body);
          if (!input.success) return fail(res, 400, 'API_SERVICE_INVALID');
          req.body = { ...input.data, model: published.agentId };
        }
        res.set('Cache-Control', 'no-store');
        next();
      } catch (error) {
        return unexpected(res, error);
      }
    },
  };
}
