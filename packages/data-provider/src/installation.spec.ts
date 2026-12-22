import { installModel } from './installation';
import { ModelInstallError } from './install';
import request from './request';

const input = { connection: 'Ollama', model: 'test:tag' };
function response(values: object[]) {
  const encoded = new TextEncoder().encode(values.map((value) => JSON.stringify(value)).join('\n'));
  return new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(encoded.slice(0, 9));
        controller.enqueue(encoded.slice(9));
        controller.close();
      },
    }),
  );
}
it('reads fragmented progress and the final completion through authenticated transport', async () => {
  const fetch = jest.spyOn(request, 'authenticatedFetch').mockResolvedValue(
    response([
      { type: 'progress', stage: 'downloading', completed: 20, total: 100 },
      { type: 'complete', model: 'test:tag', capabilities: ['text'], alreadyInstalled: false },
    ]),
  );
  const progress = jest.fn();
  const controller = new AbortController();
  expect(await installModel(input, controller.signal, progress)).toMatchObject({
    type: 'complete',
    capabilities: ['text'],
  });
  expect(progress).toHaveBeenCalledWith({
    type: 'progress',
    stage: 'downloading',
    completed: 20,
    total: 100,
  });
  expect(fetch).toHaveBeenCalledWith(
    expect.stringContaining('/models/install'),
    expect.objectContaining({ signal: controller.signal, method: 'POST' }),
  );
});
it('maps runtime failure codes and rejects false or missing completions', async () => {
  const fetch = jest.spyOn(request, 'authenticatedFetch');
  fetch.mockResolvedValueOnce(response([{ type: 'error', code: 'MODEL_INSTALL_NOT_FOUND' }]));
  await expect(installModel(input, new AbortController().signal, jest.fn())).rejects.toEqual(
    new ModelInstallError('MODEL_INSTALL_NOT_FOUND'),
  );
  fetch.mockResolvedValueOnce(
    response([
      { type: 'complete', model: 'another:tag', capabilities: ['text'], alreadyInstalled: false },
    ]),
  );
  await expect(installModel(input, new AbortController().signal, jest.fn())).rejects.toEqual(
    new ModelInstallError('MODEL_INSTALL_INVALID_RESPONSE'),
  );
  fetch.mockResolvedValueOnce(
    response([{ type: 'progress', stage: 'downloading', completed: 1, total: 100 }]),
  );
  await expect(installModel(input, new AbortController().signal, jest.fn())).rejects.toEqual(
    new ModelInstallError('MODEL_INSTALL_INVALID_RESPONSE'),
  );
});
