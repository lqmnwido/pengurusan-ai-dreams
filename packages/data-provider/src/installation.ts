import { z } from 'zod';
import type { ModelInstallRequest, ModelInstallProgress, ModelInstallComplete } from './install';
import { modelInstallCodeSchema, modelInstallEventSchema, ModelInstallError } from './install';
import * as endpoints from './api-endpoints';
import request from './request';

/** Stream safe application events; runtime diagnostics and credentials never reach this client. */
export async function installModel(
  input: ModelInstallRequest,
  signal: AbortSignal,
  onProgress: (event: ModelInstallProgress) => void,
): Promise<ModelInstallComplete> {
  const response = await request.authenticatedFetch(endpoints.modelInstall(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  });
  if (!response.ok) {
    const error = z
      .object({ code: modelInstallCodeSchema })
      .safeParse(await response.json().catch(() => undefined));
    throw new ModelInstallError(error.success ? error.data.code : 'MODEL_INSTALL_FAILED');
  }
  if (!response.body) throw new ModelInstallError('MODEL_INSTALL_INVALID_RESPONSE');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const chunk = await reader.read();
      buffer += chunk.done ? decoder.decode() : decoder.decode(chunk.value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      if (chunk.done && buffer.trim()) {
        lines.push(buffer);
        buffer = '';
      }
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = modelInstallEventSchema.parse(JSON.parse(line));
        if (event.type === 'error') throw new ModelInstallError(event.code);
        if (event.type === 'complete') {
          if (event.model !== input.model)
            throw new ModelInstallError('MODEL_INSTALL_INVALID_RESPONSE');
          return event;
        }
        onProgress(event);
      }
      if (chunk.done) throw new ModelInstallError('MODEL_INSTALL_INVALID_RESPONSE');
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
