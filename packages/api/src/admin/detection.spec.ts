import { modelDetectionConfigSchema, FileSources } from 'librechat-data-provider';
import type { Response as ExpressResponse } from 'express';
import type { AppConfig } from '@librechat/data-schemas';
import type { ServerRequest } from '~/types';
import { createModelDetectionHandlers } from './detection';

function setup(connection = 'ollama', settings = {}) {
  const config: AppConfig = {
    fileStrategy: FileSources.local,
    imageOutputType: 'png',
    config: { endpoints: { modelDetection: modelDetectionConfigSchema.parse(settings) } },
    endpoints: {
      custom: [
        {
          name: 'Local',
          baseURL: 'http://127.0.0.1:11434/v1',
          apiKey: 'server-only-secret',
          modelConnection: connection === 'ollama' ? 'ollama' : 'huggingface',
          models: { default: ['opaque-alias', 'sibling'] },
        },
      ],
    },
  };
  const fetchImpl = jest.fn<Promise<globalThis.Response>, [string, RequestInit]>();
  const getAppConfig = jest.fn().mockResolvedValue(config);
  const hasCapability = jest.fn().mockResolvedValue(true);
  const handlers = createModelDetectionHandlers({ getAppConfig, hasCapability, fetchImpl });
  const send = async (models = ['opaque-alias'], body = {}) => {
    const req = {
      user: { id: 'admin', role: 'ADMIN' },
      body: { connection: 'Local', models, ...body },
    } as unknown as ServerRequest;
    const response = {
      statusCode: 200,
      body: undefined as object | undefined,
      status: jest.fn(),
      json: jest.fn(),
    };
    response.status.mockImplementation((status: number) => {
      response.statusCode = status;
      return response;
    });
    response.json.mockImplementation((body: object) => {
      response.body = body;
      return response;
    });
    await handlers.detect(req, response as unknown as ExpressResponse);
    return response;
  };
  return { send, config, fetchImpl, getAppConfig, hasCapability };
}

it('detects an opaque Ollama alias from capabilities, with credentials staying on the server', async () => {
  const { send, fetchImpl } = setup();
  fetchImpl.mockResolvedValue(
    Response.json({
      capabilities: ['completion', 'vision'],
      modelfile: 'private-template',
      credential: 'private-provider-payload',
    }),
  );
  const result = await send();
  expect(result.statusCode).toBe(200);
  expect(result.body).toEqual({
    models: [{ id: 'opaque-alias', capabilities: ['text', 'vision'], status: 'ready' }],
  });
  expect(fetchImpl).toHaveBeenCalledWith(
    'http://127.0.0.1:11434/api/show',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ model: 'opaque-alias' }),
      redirect: 'error',
      headers: { Authorization: 'Bearer server-only-secret', 'Content-Type': 'application/json' },
    }),
  );
  expect(JSON.stringify(result.body)).not.toMatch(/private|secret/);
});

it('checks broad configuration permission before reading config or contacting a server', async () => {
  const { send, hasCapability, getAppConfig, fetchImpl } = setup();
  hasCapability.mockResolvedValue(false);
  expect((await send()).statusCode).toBe(403);
  expect(getAppConfig).not.toHaveBeenCalled();
  expect(fetchImpl).not.toHaveBeenCalled();
});

it('does not guess a category from a model name when a server has no capability metadata', async () => {
  const { send, fetchImpl } = setup();
  fetchImpl.mockResolvedValue(Response.json({ model_info: { 'general.architecture': 'unknown' } }));
  expect((await send(['whisper-looking-alias'])).body).toEqual({
    models: [{ id: 'whisper-looking-alias', capabilities: [], status: 'unsupported' }],
  });
});

it('reads task metadata from an OpenAI-compatible model list by exact ID', async () => {
  const { send, fetchImpl } = setup('huggingface');
  fetchImpl.mockImplementation(async (url) =>
    url.endsWith('/models')
      ? Response.json({
          data: [
            { id: 'opaque-alias', pipeline_tag: 'automatic-speech-recognition' },
            { id: 'sibling', pipeline_tag: 'feature-extraction' },
          ],
        })
      : new Response(null, { status: 404 }),
  );
  expect((await send(['opaque-alias', 'sibling'])).body).toEqual({
    models: [
      { id: 'opaque-alias', capabilities: ['speech-recognition'], status: 'ready' },
      { id: 'sibling', capabilities: ['embedding'], status: 'ready' },
    ],
  });
});

it('does not apply single-model info to an unrelated sibling', async () => {
  const { send, fetchImpl } = setup('huggingface');
  fetchImpl.mockImplementation(async (url) =>
    url.endsWith('/models')
      ? Response.json({ data: [{ id: 'opaque-alias' }, { id: 'sibling' }] })
      : Response.json({ model_id: 'opaque-alias', model_type: { embedding: {} } }),
  );
  expect((await send(['opaque-alias', 'sibling'])).body).toEqual({
    models: [
      { id: 'opaque-alias', capabilities: ['embedding'], status: 'ready' },
      { id: 'sibling', capabilities: [], status: 'unsupported' },
    ],
  });
});

it('reports transport failures without exposing credentials or raw diagnostics', async () => {
  const { send, fetchImpl } = setup();
  fetchImpl.mockRejectedValue(new Error('Authorization Bearer server-only-secret private URL'));
  expect((await send()).body).toEqual({
    models: [{ id: 'opaque-alias', capabilities: [], status: 'unavailable' }],
  });
});

it('honors discovery limits and the disable switch', async () => {
  const limited = setup('ollama', { maxModels: 1, concurrency: 1 });
  limited.fetchImpl.mockImplementation(async () => Response.json({ capabilities: ['embedding'] }));
  expect((await limited.send(['opaque-alias', 'sibling'])).body).toEqual({
    models: [
      { id: 'opaque-alias', capabilities: ['embedding'], status: 'ready' },
      { id: 'sibling', capabilities: [], status: 'limited' },
    ],
  });
  expect(limited.fetchImpl).toHaveBeenCalledTimes(1);
  const disabled = setup('ollama', { enabled: false });
  expect((await disabled.send()).body).toEqual({
    models: [{ id: 'opaque-alias', capabilities: [], status: 'disabled' }],
  });
  expect(disabled.fetchImpl).not.toHaveBeenCalled();
});

it('rejects oversized responses and hides database errors at the HTTP boundary', async () => {
  const oversized = setup('ollama', { maxResponseBytes: 1024 });
  oversized.fetchImpl.mockResolvedValue(
    Response.json({ capabilities: ['vision'], private: 'x'.repeat(2048) }),
  );
  expect((await oversized.send()).body).toEqual({
    models: [{ id: 'opaque-alias', capabilities: [], status: 'unavailable' }],
  });
  const failed = setup();
  failed.getAppConfig.mockRejectedValue(new Error('private database query and credential'));
  const response = await failed.send();
  expect(response.statusCode).toBe(500);
  expect(response.body).toEqual({ code: 'MODEL_DETECTION_FAILED' });
});

it('uses Ollama model information for an existing connection without a runtime-type field', async () => {
  const { config, fetchImpl, send } = setup();
  const provider = config.endpoints?.custom?.[0];
  if (!provider) throw new Error('Missing fixture connection');
  provider.name = 'Ollama';
  delete provider.modelConnection;
  fetchImpl.mockImplementation(async () =>
    Response.json({ capabilities: ['completion', 'tools'] }),
  );
  const result = await send(['llama3.2:3b'], { connection: 'Ollama' });
  expect(result.body).toEqual({
    models: [{ id: 'llama3.2:3b', capabilities: ['text'], status: 'ready' }],
  });
  expect(fetchImpl).toHaveBeenCalledTimes(1);
  expect(fetchImpl).toHaveBeenCalledWith(
    'http://127.0.0.1:11434/api/show',
    expect.objectContaining({ body: JSON.stringify({ model: 'llama3.2:3b' }) }),
  );
});

it('reports an Ollama model missing from the server as not installed', async () => {
  const { send, fetchImpl } = setup();
  fetchImpl.mockResolvedValue(new Response(null, { status: 404 }));
  expect((await send(['qwen2.5:3b'])).body).toEqual({
    models: [{ id: 'qwen2.5:3b', capabilities: [], status: 'not-installed' }],
  });
});
