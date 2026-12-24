import { z } from 'zod';
import { Router } from 'express';
import { logger } from '@librechat/data-schemas';
import { pipelineWriteSchema, pipelinesConfigSchema } from 'librechat-data-provider';
import type { AppConfig, ManagementScope, PipelineStorage } from '@librechat/data-schemas';
import type { Request, RequestHandler, Response } from 'express';
import type { PipelinesConfig } from 'librechat-data-provider';
import { getSafeErrorMetadata } from '~/utils/errors';

type PipelineRequest = Request<Record<string, string>, unknown, unknown> & { config?: AppConfig };
const identity = z.object({ id: z.string().min(1), tenantId: z.string().nullish() });
const identifier = z.string().uuid();
const revision = z.coerce.number().int().positive();
const offset = z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0);
const fail = (res: Response, status: number, code: string) => res.status(status).json({ code });

export function createPipelineRouter(storage: PipelineStorage): Router {
  const router = Router();
  function boundary(
    handler: (
      req: PipelineRequest,
      res: Response,
      scope: ManagementScope,
      config: PipelinesConfig,
    ) => Promise<void>,
  ): RequestHandler {
    return async (req: PipelineRequest, res) => {
      res.setHeader('Cache-Control', 'no-store');
      const user = identity.safeParse(req.user);
      if (!user.success) {
        fail(res, 401, 'PIPELINE_UNAUTHENTICATED');
        return;
      }
      try {
        const config = pipelinesConfigSchema.parse(req.config?.pipelines ?? {});
        if (!config.enabled) {
          fail(res, 403, 'PIPELINE_DISABLED');
          return;
        }
        await handler(req, res, { ownerId: user.data.id, tenantId: user.data.tenantId }, config);
      } catch (error) {
        logger.error('[pipelines] Operation failed', getSafeErrorMetadata(error));
        fail(res, 503, 'PIPELINE_UNAVAILABLE');
      }
    };
  }
  router.get(
    '/',
    boundary(async (req, res, scope, config) => {
      const parsed = offset.safeParse(req.query.offset);
      if (!parsed.success) {
        fail(res, 400, 'PIPELINE_INVALID_INPUT');
        return;
      }
      res.json({
        ...(await storage.list(scope, parsed.data, config.pageSize)),
        maxSteps: config.maxSteps,
        maxTools: config.maxTools,
      });
    }),
  );
  const save = (update: boolean) =>
    boundary(async (req, res, scope, config) => {
      const input = pipelineWriteSchema.partial({ revision: true }).safeParse(req.body);
      const id = identifier.safeParse(req.params.id);
      if (
        !input.success ||
        (update && (!id.success || input.data.revision === undefined)) ||
        (!update && input.data.revision !== undefined)
      ) {
        fail(res, 400, 'PIPELINE_INVALID_INPUT');
        return;
      }
      if (input.data.steps.length > config.maxSteps) {
        fail(res, 400, 'PIPELINE_TOO_MANY_STEPS');
        return;
      }
      if (
        input.data.steps.some((step) => (step.configuration?.tools.length ?? 0) > config.maxTools)
      ) {
        fail(res, 400, 'PIPELINE_TOO_MANY_TOOLS');
        return;
      }
      const current =
        update && id.success && input.data.revision !== undefined
          ? { id: id.data, revision: input.data.revision }
          : undefined;
      const { name, description, steps } = input.data;
      const result = await storage.save(scope, { name, description, steps }, current);
      if (!result.ok) {
        fail(res, 409, result.code);
        return;
      }
      res.status(update ? 200 : 201).json(result.value);
    });
  router.post('/', save(false));
  router.get(
    '/:id',
    boundary(async (req, res, scope) => {
      const id = identifier.safeParse(req.params.id);
      if (!id.success) {
        fail(res, 400, 'PIPELINE_INVALID_INPUT');
        return;
      }
      const record = await storage.get(scope, id.data);
      if (!record) {
        fail(res, 404, 'PIPELINE_SELECTION_UNAVAILABLE');
        return;
      }
      res.json(record);
    }),
  );
  router.put('/:id', save(true));
  router.delete(
    '/:id',
    boundary(async (req, res, scope) => {
      const id = identifier.safeParse(req.params.id);
      const version = revision.safeParse(req.query.revision);
      if (!id.success || !version.success) {
        fail(res, 400, 'PIPELINE_INVALID_INPUT');
        return;
      }
      if (!(await storage.remove(scope, id.data, version.data))) {
        fail(res, 409, 'PIPELINE_CONFLICT');
        return;
      }
      res.sendStatus(204);
    }),
  );
  return router;
}
