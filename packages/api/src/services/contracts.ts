import { z } from 'zod';
import { logger } from '@librechat/data-schemas';
import type { ApiServiceDraft, ApiServiceResult } from 'librechat-data-provider';
import type { Request, Response } from 'express';
import { getSafeErrorMetadata } from '~/utils/errors';

type Fields = NonNullable<ApiServiceDraft['contract']>['input'];
const fields = z.record(
  z.string(),
  z.union([z.string(), z.number().finite(), z.boolean(), z.null()]),
);
const completion = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
});

export function matchesServiceFields(value: Fields, example: Fields): boolean {
  return (
    Object.keys(value).length === Object.keys(example).length &&
    Object.entries(example).every(
      ([key, sample]) =>
        Object.prototype.hasOwnProperty.call(value, key) &&
        (sample === null ? value[key] === null : typeof sample === typeof value[key]),
    )
  );
}

/** The service owns the transport shape; the selected agent still owns its instructions. */
export function applyServiceContract(
  req: Request<Record<string, string>, unknown, unknown>,
  res: Response,
  target: ApiServiceDraft,
  persist?: (input: Fields, output: Fields[]) => Promise<ApiServiceResult>,
): boolean {
  const contract = target.contract;
  if (!contract) return false;
  const raw = req.method === 'GET' ? req.query : req.body;
  const normalized =
    req.method === 'GET' && raw && typeof raw === 'object'
      ? Object.fromEntries(
          Object.entries(raw).map(([key, value]) => {
            const sample = contract.input[key];
            if (typeof value !== 'string') return [key, value];
            if (typeof sample === 'number' && value.trim()) return [key, Number(value)];
            if (typeof sample === 'boolean' && (value === 'true' || value === 'false'))
              return [key, value === 'true'];
            if (sample === null && value === 'null') return [key, null];
            return [key, value];
          }),
        )
      : raw;
  const input = fields.safeParse(normalized);
  if (!input.success || !matchesServiceFields(input.data, contract.input)) {
    res.status(400).json({ code: 'API_SERVICE_INPUT_INVALID' });
    return true;
  }
  req.body = {
    model: target.agentId,
    messages: [
      {
        role: 'user',
        content: `Input JSON:\n${JSON.stringify(input.data)}\nReturn only a JSON array with the fields and value types in this output example:\n${JSON.stringify(contract.output)}`,
      },
    ],
    stream: false,
  };
  const send = res.json.bind(res);
  res.json = (body: unknown) => {
    if (res.statusCode >= 400) return send(body);
    const parsed = completion.safeParse(body);
    if (parsed.success) {
      try {
        const content = parsed.data.choices[0].message.content
          .trim()
          .replace(/^```(?:json)?\s*\n?/, '')
          .replace(/\n?```$/, '');
        const value = z.array(fields).safeParse(JSON.parse(content));
        if (
          value.success &&
          value.data.every((row) => matchesServiceFields(row, contract.output[0]))
        ) {
          if (persist) {
            void persist(input.data, value.data)
              .then((record) => {
                if (!res.destroyed) {
                  res.status(201);
                  send(record);
                }
              })
              .catch((error: unknown) => {
                logger.error(
                  '[apiServices] Result persistence failed',
                  getSafeErrorMetadata(error),
                );
                if (!res.destroyed) {
                  res.status(503);
                  send({ code: 'API_SERVICE_UNAVAILABLE' });
                }
              });
            return res;
          }
          return send(value.data);
        }
      } catch {
        // Invalid provider output is translated to a stable code below.
      }
    }
    res.status(502);
    return send({ code: 'API_SERVICE_OUTPUT_INVALID' });
  };
  return true;
}
