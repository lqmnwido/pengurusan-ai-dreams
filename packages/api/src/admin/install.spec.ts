import { EventEmitter } from 'node:events';
import { FileSources, modelInstallConfigSchema } from 'librechat-data-provider';
import type { Response as ExpressResponse } from 'express';
import type { AppConfig } from '@librechat/data-schemas';
import type { ServerRequest } from '~/types';
import { createModelInstallHandlers } from './install';

class Reply extends EventEmitter {
  statusCode = 200;
  headersSent = false;
  destroyed = false;
  writableNeedDrain = false;
  body?: object;
  frames: object[] = [];
  status(code: number) {
    this.statusCode = code;
    return this;
  }

  set() {
    return this;
  }

  flushHeaders() {
    this.headersSent = true;
  }

  write(value: string) {
    this.frames.push(JSON.parse(value));
    return true;
  }

  end(value?: string) {
    if (value) this.write(value);
    return this;
  }

  json(value: object) {
    this.body = value;
    return this;
  }
}
function lines(values: object[]) {
  const bytes = new TextEncoder().encode(
    values.map((value) => JSON.stringify(value)).join('\n') + '\n',
  );
  return new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.slice(0, 11));
        controller.enqueue(bytes.slice(11));
        controller.close();
      },
    }),
  );
}
function setup(settings = {}) {
  const config: AppConfig = {
    fileStrategy: FileSources.local,
    imageOutputType: 'png',
    config: { endpoints: { modelInstall: modelInstallConfigSchema.parse(settings) } },
    endpoints: {
      custom: [
        {
          name: 'Ollama',
          baseURL: 'http://localhost:11434/v1',
          apiKey: 'private-runtime-key',
          models: { default: ['test:tag'] },
        },
      ],
    },
  };
  const fetchImpl = jest.fn<Promise<Response>, [string, RequestInit]>();
  const getAppConfig = jest.fn().mockResolvedValue(config);
  const hasCapability = jest.fn().mockResolvedValue(true);
  const recordAuditEntry = jest.fn().mockResolvedValue(undefined);
  const handlers = createModelInstallHandlers({
    getAppConfig,
    hasCapability,
    fetchImpl,
    recordAuditEntry,
    auditFailClosed: true,
  });
  const start = (model = 'test:tag') => {
    const req = Object.assign(new EventEmitter(), {
      user: { id: 'admin', role: 'ADMIN' },
      body: { connection: 'Ollama', model },
      headers: {},
    });
    const res = new Reply();
    const done = handlers.install(
      req as unknown as ServerRequest,
      res as unknown as ExpressResponse,
    );
    return { req, res, done };
  };
  return { config, fetchImpl, getAppConfig, hasCapability, recordAuditEntry, start };
}

it('pulls a missing model, streams bounded progress and verifies metadata before reporting completion', async () => {
  const fixture = setup();
  let installed = false;
  fixture.fetchImpl.mockImplementation(async (url) => {
    if (url.endsWith('/api/show'))
      return installed
        ? Response.json({ capabilities: ['completion', 'vision'] })
        : new Response(null, { status: 404 });
    installed = true;
    return lines([
      { status: 'pulling manifest' },
      { status: 'pulling private-runtime-key', digest: 'sha256:one', completed: 25, total: 100 },
      { status: 'pulling layer', digest: 'sha256:one', completed: 100, total: 100 },
      { status: 'verifying sha256 digest' },
      { status: 'success' },
    ]);
  });
  const { res, done } = fixture.start();
  await done;
  expect(res.frames).toContainEqual({
    type: 'progress',
    stage: 'downloading',
    completed: 25,
    total: 100,
  });
  expect(res.frames[res.frames.length - 1]).toEqual({
    type: 'complete',
    model: 'test:tag',
    capabilities: ['text', 'vision'],
    alreadyInstalled: false,
  });
  expect(fixture.fetchImpl).toHaveBeenCalledWith(
    'http://localhost:11434/api/pull',
    expect.objectContaining({
      body: JSON.stringify({ model: 'test:tag', stream: true }),
      redirect: 'error',
      headers: { Authorization: 'Bearer private-runtime-key', 'Content-Type': 'application/json' },
    }),
  );
  expect(fixture.recordAuditEntry.mock.calls.map(([event]) => event.outcome)).toEqual([
    'pending',
    'success',
  ]);
  expect(JSON.stringify(res.frames)).not.toContain('private-runtime-key');
});

it('skips downloading an installed model', async () => {
  const fixture = setup();
  fixture.fetchImpl.mockImplementation(async () => Response.json({ capabilities: ['embedding'] }));
  const { res, done } = fixture.start();
  await done;
  expect(fixture.fetchImpl).toHaveBeenCalledTimes(1);
  expect(res.frames[res.frames.length - 1]).toEqual({
    type: 'complete',
    model: 'test:tag',
    capabilities: ['embedding'],
    alreadyInstalled: true,
  });
});

it('checks authorization and the enabled switch before contacting Ollama', async () => {
  const denied = setup();
  denied.hasCapability.mockResolvedValue(false);
  const request = denied.start();
  await request.done;
  expect(request.res.statusCode).toBe(403);
  expect(denied.fetchImpl).not.toHaveBeenCalled();
  expect(denied.getAppConfig).not.toHaveBeenCalled();
  const disabled = setup({ enabled: false });
  const disabledRequest = disabled.start();
  await disabledRequest.done;
  expect(disabledRequest.res.body).toEqual({ code: 'MODEL_INSTALL_DISABLED' });
  expect(disabled.fetchImpl).not.toHaveBeenCalled();
});

it('reports an invalid tag without exposing upstream diagnostics or a false completion', async () => {
  const fixture = setup();
  fixture.fetchImpl.mockImplementation(async (url) =>
    url.endsWith('/api/show')
      ? new Response(null, { status: 404 })
      : lines([{ error: 'private-runtime-key: pull model manifest: file does not exist' }]),
  );
  const { res, done } = fixture.start();
  await done;
  expect(res.frames[res.frames.length - 1]).toEqual({
    type: 'error',
    code: 'MODEL_INSTALL_NOT_FOUND',
  });
  expect(JSON.stringify(res.frames)).not.toContain('private-runtime-key');
  expect(
    fixture.recordAuditEntry.mock.calls[fixture.recordAuditEntry.mock.calls.length - 1]?.[0],
  ).toMatchObject({
    outcome: 'failure',
    metadata: { code: 'MODEL_INSTALL_NOT_FOUND' },
  });
});

it('does not accept a truncated download or an unverified success', async () => {
  const truncated = setup();
  truncated.fetchImpl.mockImplementation(async (url) =>
    url.endsWith('/api/show')
      ? new Response(null, { status: 404 })
      : lines([{ status: 'pulling manifest' }]),
  );
  const first = truncated.start();
  await first.done;
  expect(first.res.frames[first.res.frames.length - 1]).toEqual({
    type: 'error',
    code: 'MODEL_INSTALL_INVALID_RESPONSE',
  });
  const unverified = setup();
  unverified.fetchImpl.mockImplementation(async (url) =>
    url.endsWith('/api/show')
      ? new Response(null, { status: 404 })
      : lines([{ status: 'success' }]),
  );
  const second = unverified.start();
  await second.done;
  expect(second.res.frames[second.res.frames.length - 1]).toEqual({
    type: 'error',
    code: 'MODEL_INSTALL_VERIFY_FAILED',
  });
});

it('cancels the upstream stream and releases the connection slot when the browser disconnects', async () => {
  const fixture = setup();
  let waiting: () => void = () => undefined;
  const started = new Promise<void>((resolve) => {
    waiting = resolve;
  });
  fixture.fetchImpl.mockImplementation(async (url, init) => {
    if (url.endsWith('/api/show')) return new Response(null, { status: 404 });
    return new Response(
      new ReadableStream({
        start(controller) {
          init.signal?.addEventListener('abort', () => controller.error(new Error('aborted')));
          waiting();
        },
      }),
    );
  });
  const first = fixture.start();
  await started;
  const busy = fixture.start('second:tag');
  await busy.done;
  expect(busy.res.body).toEqual({ code: 'MODEL_INSTALL_BUSY' });
  first.res.destroyed = true;
  first.res.emit('close');
  await first.done;
  expect(
    fixture.recordAuditEntry.mock.calls[fixture.recordAuditEntry.mock.calls.length - 1]?.[0],
  ).toMatchObject({
    outcome: 'failure',
    metadata: { code: 'MODEL_INSTALL_CANCELLED' },
  });
  fixture.fetchImpl.mockImplementation(async () => Response.json({ capabilities: ['completion'] }));
  const retry = fixture.start();
  await retry.done;
  expect(retry.res.frames[retry.res.frames.length - 1]).toMatchObject({
    type: 'complete',
    alreadyInstalled: true,
  });
});

it('fails before pulling if the required audit record cannot be written', async () => {
  const fixture = setup();
  fixture.recordAuditEntry.mockRejectedValue(new Error('private database diagnostic'));
  const { res, done } = fixture.start();
  await done;
  expect(res.body).toEqual({ code: 'MODEL_INSTALL_FAILED' });
  expect(fixture.fetchImpl).not.toHaveBeenCalled();
});
