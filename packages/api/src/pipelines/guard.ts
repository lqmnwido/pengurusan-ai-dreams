import { z } from 'zod';
import { logger } from '@librechat/data-schemas';
import { agentPipelineIdSchema, pipelinesConfigSchema } from 'librechat-data-provider';
import type { PipelineStorage, AppConfig } from '@librechat/data-schemas';
import type { Request, RequestHandler } from 'express';
import { getSafeErrorMetadata } from '~/utils/errors';

const input = z.object({ pipelineId: agentPipelineIdSchema });
const identity = z.object({ id: z.string().min(1), tenantId: z.string().nullish() });

/** Validates an explicitly selected pipeline; omitted fields preserve an agent's stored link. */
export function createAgentPipelineGuard(storage: PipelineStorage): RequestHandler {
  return async (req: Request & { config?: AppConfig }, res, next) => {
    const body = input.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({ code: 'PIPELINE_INVALID_INPUT' });
      return;
    }
    if (!body.data.pipelineId) {
      next();
      return;
    }
    const user = identity.safeParse(req.user);
    if (!user.success) {
      res.status(401).json({ code: 'PIPELINE_UNAUTHENTICATED' });
      return;
    }
    try {
      if (!pipelinesConfigSchema.parse(req.config?.pipelines ?? {}).enabled) {
        res.status(403).json({ code: 'PIPELINE_DISABLED' });
        return;
      }
      const record = await storage.get(
        { ownerId: user.data.id, tenantId: user.data.tenantId },
        body.data.pipelineId,
      );
      if (!record?.steps.some((step) => step.configuration?.model)) {
        res.status(400).json({ code: 'PIPELINE_SELECTION_UNAVAILABLE' });
        return;
      }
      next();
    } catch (error) {
      logger.error('[pipelines] Agent selection validation failed', getSafeErrorMetadata(error));
      res.status(503).json({ code: 'PIPELINE_UNAVAILABLE' });
    }
  };
}
