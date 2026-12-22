import { EventEmitter } from 'events';
import { FileSources } from 'librechat-data-provider';
import type { Response as ExpressResponse } from 'express';
import type { AppConfig } from '@librechat/data-schemas';
import type { ServerRequest } from '~/types';
import { createPlaygroundHandler } from './playground';

function setup() {
  const config: AppConfig = {
    config: {},
    fileStrategy: FileSources.local,
    imageOutputType: 'png',
    endpoints: {
      custom: [
        {
          name: 'Ollama',
          baseURL: 'http://localhost:11434/v1',
          apiKey: 'private',
          models: { default: ['demo'] },
        },
      ],
    },
  };
  const fetchImpl = jest.fn<Promise<Response>, [string, RequestInit]>();
  const getRequestModelsConfig = jest
    .fn()
    .mockResolvedValue({ ok: true, modelsConfig: { ollama: ['demo'] } });
  const handle = createPlaygroundHandler({ fetchImpl, getRequestModelsConfig });
  const res = Object.assign(new EventEmitter(), {
    setHeader: jest.fn(),
    sendStatus: jest.fn(),
    json: jest.fn(),
  });
  const run = (extra: Record<string, string> = {}) =>
    handle(
      {
        user: { id: 'user', role: 'USER' },
        config,
        body: { endpoint: 'ollama', model: 'demo', prompt: 'private prompt', ...extra },
      } as unknown as ServerRequest,
      res as unknown as ExpressResponse,
    );
  return { run, fetchImpl, res, getRequestModelsConfig, config };
}

it('sends one standalone prompt to the configured provider without a chat or database service', async () => {
  const { run, fetchImpl, res } = setup();
  fetchImpl.mockResolvedValue(
    Response.json({
      choices: [{ message: { content: 'private output' } }],
      usage: { total_tokens: 12 },
    }),
  );
  await run();
  expect(fetchImpl).toHaveBeenCalledTimes(1);
  const [url, options] = fetchImpl.mock.calls[0];
  expect(url).toBe('http://localhost:11434/v1/chat/completions');
  expect(JSON.parse(String(options.body))).toEqual({
    model: 'demo',
    messages: [{ role: 'user', content: 'private prompt' }],
    store: false,
    stream: false,
  });
  expect(res.json).toHaveBeenCalledWith({
    output: 'private output',
    configuration: { endpoint: 'ollama', model: 'demo', parameters: {} },
    tokens: 12,
    elapsedMs: expect.any(Number),
  });
  expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
});
it('rejects arbitrary URLs, disabled models and models outside the user catalog', async () => {
  const { run, fetchImpl, res } = setup();
  await run({ url: 'https://example.com' });
  expect(res.sendStatus).toHaveBeenCalledWith(400);
  await run({ model: 'other' });
  expect(res.sendStatus).toHaveBeenCalledWith(403);
  expect(fetchImpl).not.toHaveBeenCalled();
});
it('does not expose provider diagnostics or request text on failure', async () => {
  const { run, fetchImpl, res } = setup();
  fetchImpl.mockRejectedValue(new Error('private prompt and credentials'));
  await run();
  expect(res.sendStatus).toHaveBeenCalledWith(502);
  expect(res.json).not.toHaveBeenCalled();
});
it('cancels provider work on disconnect', async () => {
  const { run, fetchImpl, res } = setup();
  fetchImpl.mockImplementation(async (_url, options) => {
    res.emit('close');
    expect(options.signal?.aborted).toBe(true);
    throw new Error('stopped');
  });
  await run();
  expect(fetchImpl).toHaveBeenCalled();
  expect(res.sendStatus).not.toHaveBeenCalled();
  expect(res.json).not.toHaveBeenCalled();
});

it('validates the selected agent and rejects overrides and cross-tenant records before inference', async () => {
  const { fetchImpl, getRequestModelsConfig, config, res } = setup();
  const getAgent = jest
    .fn()
    .mockResolvedValue({ id: 'agent_demo', provider: 'Ollama', model: 'demo', tenantId: 'other' });
  const resolveLinkedInstructions = Object.assign(jest.fn(), { recordUse: jest.fn() });
  const handler = createPlaygroundHandler({
    fetchImpl,
    getRequestModelsConfig,
    agents: { getAgent, resolveLinkedInstructions },
  });
  const run = (body: object) =>
    handler(
      {
        params: { id: 'agent_demo' },
        user: { id: 'user', tenantId: 'tenant' },
        config,
        body,
      } as unknown as ServerRequest,
      res as unknown as ExpressResponse,
    );
  await run({ prompt: 'private', model: 'demo' });
  expect(res.sendStatus).toHaveBeenCalledWith(400);
  expect(getAgent).not.toHaveBeenCalled();
  await run({ prompt: 'private' });
  expect(getAgent).toHaveBeenCalledWith({ id: 'agent_demo', tenantId: 'tenant' });
  expect(res.sendStatus).toHaveBeenCalledWith(403);
  expect(fetchImpl).not.toHaveBeenCalled();
});
