import { z } from 'zod';
import { Router } from 'express';
import { logger } from '@librechat/data-schemas';
import {
  datasetWriteSchema,
  datasetFolderSchema,
  datasetFiltersSchema,
  savedTestInputSchema,
  playgroundConfigSchema,
} from 'librechat-data-provider';
import type { AiManagementStorage, AppConfig, ManagementScope } from '@librechat/data-schemas';
import type { Request, RequestHandler, Response } from 'express';
import { getSafeErrorMetadata } from '~/utils/errors';

type ManagementRequest = Request<Record<string, string>, unknown, unknown> & { config?: AppConfig };
const identity = z.object({ id: z.string().min(1), tenantId: z.string().nullish() });
const identifier = z.string().uuid();
const offsetSchema = z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0);
function scope(req: ManagementRequest): ManagementScope | null {
  const user = identity.safeParse(req.user);
  return user.success ? { ownerId: user.data.id, tenantId: user.data.tenantId } : null;
}
const fail = (res: Response, status: number, code: string) => res.status(status).json({ code });
function boundary(
  handler: (req: ManagementRequest, res: Response, owner: ManagementScope) => Promise<void>,
): RequestHandler {
  return async (req: ManagementRequest, res) => {
    const owner = scope(req);
    if (!owner) {
      fail(res, 401, 'AI_MANAGEMENT_UNAUTHENTICATED');
      return;
    }
    try {
      await handler(req, res, owner);
    } catch (error) {
      logger.error('[aiManagement] Operation failed', getSafeErrorMetadata(error));
      fail(res, 503, 'AI_MANAGEMENT_UNAVAILABLE');
    }
  };
}

export function createDatasetRouter(storage: AiManagementStorage): Router {
  const router = Router();
  router.use((req: ManagementRequest, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.config?.knowledgeBase?.enabled !== true) {
      fail(res, 403, 'AI_MANAGEMENT_DISABLED');
      return;
    }
    next();
  });
  router.get(
    '/',
    boundary(async (req, res, owner) => {
      const offset = offsetSchema.safeParse(req.query.offset);
      const filters = datasetFiltersSchema.safeParse(req.query);
      if (!offset.success || !filters.success) {
        fail(res, 400, 'AI_MANAGEMENT_INVALID_INPUT');
        return;
      }
      res.json(
        await storage.listDatasets(
          owner,
          offset.data,
          req.config!.knowledgeBase!.datasetPageSize,
          filters.data,
        ),
      );
    }),
  );
  router.get(
    '/organization',
    boundary(async (_req, res, owner) => {
      res.json(await storage.getDatasetOrganization(owner));
    }),
  );
  router.post(
    '/folders',
    boundary(async (req, res, owner) => {
      const folder = z
        .object({ path: datasetFolderSchema.refine((value) => value.length > 0) })
        .strict()
        .safeParse(req.body);
      if (!folder.success) {
        fail(res, 400, 'AI_MANAGEMENT_INVALID_INPUT');
        return;
      }
      await storage.createDatasetFolder(owner, folder.data.path);
      res.status(201).json({ path: folder.data.path });
    }),
  );
  router.delete(
    '/folders',
    boundary(async (req, res, owner) => {
      const folder = datasetFolderSchema
        .refine((value) => value.length > 0)
        .safeParse(req.query.path);
      if (!folder.success) {
        fail(res, 400, 'AI_MANAGEMENT_INVALID_INPUT');
        return;
      }
      if (!(await storage.deleteDatasetFolder(owner, folder.data))) {
        fail(res, 409, 'DATASET_FOLDER_NOT_EMPTY');
        return;
      }
      res.sendStatus(204);
    }),
  );
  const save = (update: boolean) =>
    boundary(async (req, res, owner) => {
      const body = datasetWriteSchema.partial({ revision: true }).safeParse(req.body);
      const id = identifier.safeParse(req.params.id);
      if (
        !body.success ||
        (update && (!id.success || body.data.revision === undefined)) ||
        (!update && body.data.revision !== undefined)
      ) {
        fail(res, 400, 'AI_MANAGEMENT_INVALID_INPUT');
        return;
      }
      if (body.data.fileIds.length > req.config!.knowledgeBase!.maxDatasetFiles) {
        fail(res, 400, 'DATASET_TOO_MANY_FILES');
        return;
      }
      const current =
        update && id.success && body.data.revision !== undefined
          ? { id: id.data, revision: body.data.revision }
          : undefined;
      const { name, description, tags, fileIds, folder, category } = body.data;
      const result = await storage.saveDataset(
        owner,
        {
          name,
          description,
          tags,
          fileIds,
          ...(folder !== undefined ? { folder } : {}),
          ...(category !== undefined ? { category } : {}),
        },
        current,
      );
      if (!result.ok) {
        fail(res, result.code === 'DATASET_CONFLICT' ? 409 : 400, result.code);
        return;
      }
      res.status(update ? 200 : 201).json(result.value);
    });
  router.post('/', save(false));
  router.put('/:id', save(true));
  router.delete(
    '/:id',
    boundary(async (req, res, owner) => {
      const id = identifier.safeParse(req.params.id);
      const revision = z.coerce.number().int().positive().safeParse(req.query.revision);
      if (!id.success || !revision.success) {
        fail(res, 400, 'AI_MANAGEMENT_INVALID_INPUT');
        return;
      }
      if (!(await storage.deleteDataset(owner, id.data, revision.data))) {
        fail(res, 409, 'DATASET_CONFLICT');
        return;
      }
      res.sendStatus(204);
    }),
  );
  return router;
}

export function createSavedTestRouter(storage: AiManagementStorage): Router {
  const router = Router();
  router.use((req: ManagementRequest, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    const config = playgroundConfigSchema.parse(req.config?.config?.endpoints?.playground ?? {});
    if (!config.enabled || !config.historyEnabled) {
      fail(res, 403, 'AI_MANAGEMENT_DISABLED');
      return;
    }
    next();
  });
  router.get(
    '/',
    boundary(async (req, res, owner) => {
      const offset = offsetSchema.safeParse(req.query.offset);
      if (!offset.success) {
        fail(res, 400, 'AI_MANAGEMENT_INVALID_INPUT');
        return;
      }
      const config = playgroundConfigSchema.parse(req.config?.config?.endpoints?.playground ?? {});
      res.json(await storage.listTests(owner, offset.data, config.historyPageSize));
    }),
  );
  router.post(
    '/',
    boundary(async (req, res, owner) => {
      const body = savedTestInputSchema.safeParse(req.body);
      if (!body.success) {
        fail(res, 400, 'AI_MANAGEMENT_INVALID_INPUT');
        return;
      }
      const config = playgroundConfigSchema.parse(req.config?.config?.endpoints?.playground ?? {});
      if (
        body.data.prompt.length > config.maxSavedPromptChars ||
        Buffer.byteLength(JSON.stringify(body.data)) > config.maxResponseBytes
      ) {
        fail(res, 413, 'AI_MANAGEMENT_INVALID_INPUT');
        return;
      }
      res.status(201).json(await storage.saveTest(owner, body.data));
    }),
  );
  router.get(
    '/:id',
    boundary(async (req, res, owner) => {
      const id = identifier.safeParse(req.params.id);
      if (!id.success) {
        fail(res, 400, 'AI_MANAGEMENT_INVALID_INPUT');
        return;
      }
      const record = await storage.getTest(owner, id.data);
      if (!record) {
        fail(res, 404, 'SAVED_TEST_NOT_FOUND');
        return;
      }
      res.json(record);
    }),
  );
  router.delete(
    '/:id',
    boundary(async (req, res, owner) => {
      const id = identifier.safeParse(req.params.id);
      if (!id.success) {
        fail(res, 400, 'AI_MANAGEMENT_INVALID_INPUT');
        return;
      }
      if (!(await storage.deleteTest(owner, id.data))) {
        fail(res, 404, 'SAVED_TEST_NOT_FOUND');
        return;
      }
      res.sendStatus(204);
    }),
  );
  return router;
}
