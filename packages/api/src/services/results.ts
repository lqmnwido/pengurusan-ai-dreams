import { z } from 'zod';
import { apiServicesConfigSchema, apiServiceResultUpdateSchema } from 'librechat-data-provider';
import type { ApiServiceDraft, ApiServiceResultScope } from 'librechat-data-provider';
import type { ApiServiceMethods, AppConfig } from '@librechat/data-schemas';
import type { Request, Response, NextFunction } from 'express';
import { matchesServiceFields } from './contracts';

export interface ServiceResultContext {
  scope: ApiServiceResultScope;
  target: ApiServiceDraft;
  input: unknown;
}
const integer = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().int().safe().nonnegative());

export async function handleServiceResults(
  req: Request<Record<string, string>, unknown, unknown>,
  res: Response,
  next: NextFunction,
  storage: ApiServiceMethods,
  context: ServiceResultContext,
  config: AppConfig['apiServices'],
): Promise<void> {
  if (req.method === 'POST') {
    if (req.params.recordId) {
      res.status(405).json({ code: 'API_SERVICE_METHOD_NOT_ALLOWED' });
      return;
    }
    next();
    return;
  }
  const { scope, target } = context;
  const id = req.params.recordId;
  if (id && !z.string().uuid().safeParse(id).success) {
    res.status(400).json({ code: 'API_SERVICE_INVALID' });
    return;
  }
  if (req.method === 'GET' && !id) {
    const offset = integer.safeParse(req.query.offset ?? '0');
    const limit = integer
      .refine((value) => value > 0 && value <= 100)
      .safeParse(req.query.limit ?? String(apiServicesConfigSchema.parse(config ?? {}).pageSize));
    if (!offset.success || !limit.success) {
      res.status(400).json({ code: 'API_SERVICE_INVALID' });
      return;
    }
    res.json(await storage.listApiServiceResults(scope, offset.data, limit.data));
    return;
  }
  if (!id) {
    res.status(405).json({ code: 'API_SERVICE_METHOD_NOT_ALLOWED' });
    return;
  }
  if (req.method === 'GET') {
    const record = await storage.getApiServiceResult(scope, id);
    if (!record) {
      res.status(404).json({ code: 'API_SERVICE_RESULT_NOT_FOUND' });
      return;
    }
    res.json(record);
    return;
  }
  if (req.method === 'PUT') {
    const contract = target.contract;
    const body = apiServiceResultUpdateSchema.safeParse(context.input);
    if (
      !body.success ||
      !contract ||
      !matchesServiceFields(body.data.input, contract.input) ||
      !body.data.output.every((row) => matchesServiceFields(row, contract.output[0]))
    ) {
      res.status(400).json({ code: 'API_SERVICE_INPUT_INVALID' });
      return;
    }
    const record = await storage.updateApiServiceResult(scope, id, body.data.revision, {
      input: body.data.input,
      output: body.data.output,
    });
    if (!record) {
      res.status(409).json({ code: 'API_SERVICE_RESULT_CONFLICT' });
      return;
    }
    res.json(record);
    return;
  }
  if (req.method === 'DELETE') {
    const revision = integer.refine((value) => value > 0).safeParse(req.query.revision);
    if (!revision.success) {
      res.status(400).json({ code: 'API_SERVICE_INVALID' });
      return;
    }
    if (!(await storage.deleteApiServiceResult(scope, id, revision.data))) {
      res.status(409).json({ code: 'API_SERVICE_RESULT_CONFLICT' });
      return;
    }
    res.status(204).end();
    return;
  }
  res.status(405).json({ code: 'API_SERVICE_METHOD_NOT_ALLOWED' });
}
