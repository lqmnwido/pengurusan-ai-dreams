import { z } from 'zod';
import {
  capabilitiesFromMetadata,
  modelDetectionConfigSchema,
  modelMetadataRequestSchema,
} from 'librechat-data-provider';
import type { ModelMetadataResult } from 'librechat-data-provider';
import type { Response } from 'express';
import type { ModelConnectionDeps } from './connection';
import type { ServerRequest } from '~/types';
import { resolveModelServer } from './connection';

type FetchMetadata = (url: string, init: RequestInit) => Promise<globalThis.Response>;
export interface ModelDetectionDeps extends ModelConnectionDeps {
  fetchImpl: FetchMetadata;
}
const listSchema = z.object({ data: z.array(z.object({ id: z.string() }).passthrough()) });
class MetadataUnavailable extends Error {}

export async function readMetadata(response: globalThis.Response, limit: number): Promise<unknown> {
  if (response.status === 404 || response.status === 405) {
    await response.body?.cancel();
    return null;
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new MetadataUnavailable();
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new MetadataUnavailable();
      }
      chunks.push(chunk.value);
    }
    const bytes = Buffer.concat(chunks);
    return JSON.parse(bytes.toString('utf8'));
  } catch {
    throw new MetadataUnavailable();
  } finally {
    reader.releaseLock();
  }
}

export function createModelDetectionHandlers(deps: ModelDetectionDeps) {
  return {
    detect: async (req: ServerRequest, res: Response): Promise<Response> => {
      try {
        const input = modelMetadataRequestSchema.safeParse(req.body);
        if (!input.success) return res.status(400).json({ code: 'MODEL_DETECTION_INVALID' });
        const server = await resolveModelServer(deps, req, input.data.connection);
        if (!server.ok) return res.status(server.status).json({ code: server.code });
        const settings = modelDetectionConfigSchema.parse(
          server.config.config?.endpoints?.modelDetection ?? {},
        );
        const ids = [...new Set(input.data.models)];
        const result = (
          id: string,
          status: ModelMetadataResult['status'],
          value?: unknown,
        ): ModelMetadataResult => {
          const capabilities = capabilitiesFromMetadata(value);
          return { id, status: capabilities.length ? 'ready' : status, capabilities };
        };
        if (!settings.enabled) return res.json({ models: ids.map((id) => result(id, 'disabled')) });
        if (server.userProvided)
          return res.json({ models: ids.map((id) => result(id, 'unsupported')) });
        const { headers, apiURL, rootURL, runtime: connection } = server;
        async function request(url: string, body?: object): Promise<unknown> {
          try {
            const response = await deps.fetchImpl(url, {
              method: body ? 'POST' : 'GET',
              headers: { ...headers, ...(body ? { 'Content-Type': 'application/json' } : {}) },
              ...(body ? { body: JSON.stringify(body) } : {}),
              redirect: 'error',
              signal: AbortSignal.timeout(settings.timeoutMs),
            });
            return await readMetadata(response, settings.maxResponseBytes);
          } catch {
            throw new MetadataUnavailable();
          }
        }
        const selected = ids.slice(0, settings.maxModels);
        const models = new Map<string, ModelMetadataResult>(
          ids.map((id) => [id, result(id, 'limited')]),
        );
        if (connection === 'ollama') {
          let cursor = 0;
          await Promise.all(
            Array.from({ length: Math.min(settings.concurrency, selected.length) }, async () => {
              while (cursor < selected.length) {
                const id = selected[cursor++];
                try {
                  const metadata = await request(`${rootURL}/api/show`, { model: id });
                  models.set(
                    id,
                    result(id, metadata === null ? 'not-installed' : 'unsupported', metadata),
                  );
                } catch (error) {
                  if (!(error instanceof MetadataUnavailable)) throw error;
                  models.set(id, result(id, 'unavailable'));
                }
              }
            }),
          );
        } else {
          let list: z.infer<typeof listSchema> | null = null;
          let unavailable = false;
          try {
            const parsed = listSchema.safeParse(await request(`${apiURL}/models`));
            if (parsed.success) list = parsed.data;
          } catch (error) {
            if (!(error instanceof MetadataUnavailable)) throw error;
            unavailable = true;
          }
          let info: unknown = null;
          if (connection === 'huggingface') {
            try {
              info = await request(`${rootURL}/info`);
            } catch (error) {
              if (!(error instanceof MetadataUnavailable)) throw error;
              unavailable = true;
            }
          }
          for (const id of selected) {
            const entry = list?.data.find((entry) => entry.id === id);
            const fromList = result(id, unavailable ? 'unavailable' : 'unsupported', entry);
            // /info describes one served model; never apply it to unrelated aliases in a multi-model server.
            const infoId = z.object({ model_id: z.string() }).safeParse(info);
            const detected =
              infoId.success && infoId.data.model_id === id
                ? result(id, fromList.status, info)
                : fromList;
            models.set(id, detected.capabilities.length ? detected : fromList);
          }
        }
        return res.json({ models: [...models.values()] });
      } catch {
        return res.status(500).json({ code: 'MODEL_DETECTION_FAILED' });
      }
    },
  };
}
