import { z } from 'zod';
import { once } from 'node:events';
import {
  capabilitiesFromMetadata,
  modelInstallConfigSchema,
  modelInstallRequestSchema,
  modelDetectionConfigSchema,
} from 'librechat-data-provider';
import type {
  ModelInstallCode,
  ModelInstallProgress,
  ModelInstallComplete,
} from 'librechat-data-provider';
import type { Response } from 'express';
import type { ModelDetectionDeps } from './detection';
import type { RecordAuditEntry } from './audit';
import type { ServerRequest } from '~/types';
import { resolveModelServer } from './connection';
import { createAdminAuditEmitter } from './audit';
import { readModelStream } from './stream';
import { readMetadata } from './detection';

interface ModelInstallDeps extends ModelDetectionDeps {
  recordAuditEntry?: RecordAuditEntry;
  auditFailClosed?: boolean;
}
const pullFrame = z.object({
  status: z.string().optional(),
  error: z.string().optional(),
  digest: z.string().max(512).optional(),
  total: z.number().finite().nonnegative().optional(),
  completed: z.number().finite().nonnegative().optional(),
});
class InstallFailure extends Error {
  constructor(public code: ModelInstallCode) {
    super(code);
  }
}

export function createModelInstallHandlers(deps: ModelInstallDeps) {
  const active = new Map<string, number>();
  const audit = createAdminAuditEmitter({
    recordAuditEntry: deps.recordAuditEntry,
    failClosed: deps.auditFailClosed,
    logPrefix: '[modelInstall]',
  });
  const terminalAudit = createAdminAuditEmitter({
    recordAuditEntry: deps.recordAuditEntry,
    logPrefix: '[modelInstall]',
  });
  return {
    install: async (req: ServerRequest, res: Response): Promise<Response | void> => {
      const input = modelInstallRequestSchema.safeParse(req.body);
      if (!input.success) return res.status(400).json({ code: 'MODEL_INSTALL_FAILED' });
      const data = input.data;
      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      let heartbeat: ReturnType<typeof setInterval> | undefined;
      let key: string | undefined;
      let acquired = false;
      let pending = false;
      let completed = false;
      let timedOut = false;
      const event = {
        action: 'model.installed' as const,
        target: { type: 'model', id: data.model, name: data.model },
        metadata: { connection: data.connection },
      };
      const cancel = () => {
        if (!completed) controller.abort();
      };
      try {
        const server = await resolveModelServer(deps, req, data.connection);
        if (!server.ok)
          return res.status(server.status).json({
            code: server.status === 403 ? 'MODEL_INSTALL_FORBIDDEN' : 'MODEL_INSTALL_FAILED',
          });
        if (server.userProvided || server.runtime !== 'ollama')
          return res.status(400).json({ code: 'MODEL_INSTALL_UNSUPPORTED' });
        const settings = modelInstallConfigSchema.parse(
          server.config.config?.endpoints?.modelInstall ?? {},
        );
        const detection = modelDetectionConfigSchema.parse(
          server.config.config?.endpoints?.modelDetection ?? {},
        );
        if (!settings.enabled) return res.status(403).json({ code: 'MODEL_INSTALL_DISABLED' });
        key = JSON.stringify([req.user?.tenantId, server.rootURL]);
        if ((active.get(key) ?? 0) >= settings.maxConcurrent)
          return res.status(409).json({ code: 'MODEL_INSTALL_BUSY' });
        active.set(key, (active.get(key) ?? 0) + 1);
        acquired = true;
        await audit(req, { ...event, outcome: 'pending' });
        pending = true;
        res.on('close', cancel);
        req.on('aborted', cancel);
        timer = setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, settings.timeoutMs);
        const request = (path: string, body: object) =>
          deps.fetchImpl(`${server.rootURL}${path}`, {
            method: 'POST',
            headers: { ...server.headers, 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            redirect: 'error',
            signal:
              path === '/api/show'
                ? AbortSignal.any([controller.signal, AbortSignal.timeout(detection.timeoutMs)])
                : controller.signal,
          });
        async function show() {
          const response = await request('/api/show', { model: data.model });
          return readMetadata(response, detection.maxResponseBytes);
        }
        let last: ModelInstallProgress = {
          type: 'progress',
          stage: 'checking',
          completed: 0,
          total: 0,
        };
        res.status(200).set({
          'Content-Type': 'application/x-ndjson',
          'Cache-Control': 'no-store',
          'X-Accel-Buffering': 'no',
        });
        res.flushHeaders();
        async function send(value: ModelInstallProgress | ModelInstallComplete) {
          if (controller.signal.aborted || res.destroyed)
            throw new InstallFailure('MODEL_INSTALL_CANCELLED');
          if (!res.write(JSON.stringify(value) + '\n'))
            await once(res, 'drain', { signal: controller.signal });
        }
        heartbeat = setInterval(() => {
          if (!res.destroyed && !res.writableNeedDrain) res.write(JSON.stringify(last) + '\n');
        }, settings.heartbeatMs);
        await send(last);
        let metadata = await show();
        const alreadyInstalled = metadata !== null;
        if (!alreadyInstalled) {
          const response = await request('/api/pull', { model: data.model, stream: true });
          if (!response.ok || !response.body) {
            await response.body?.cancel();
            if (response.status === 401 || response.status === 403)
              throw new InstallFailure('MODEL_INSTALL_AUTH');
            if (response.status === 404) throw new InstallFailure('MODEL_INSTALL_NOT_FOUND');
            throw new InstallFailure('MODEL_INSTALL_UNAVAILABLE');
          }
          const layers = new Map<string, { completed: number; total: number }>();
          let success = false;
          for await (const raw of readModelStream(response.body, settings.maxFrameBytes)) {
            const parsed = pullFrame.safeParse(raw);
            if (!parsed.success) throw new InstallFailure('MODEL_INSTALL_INVALID_RESPONSE');
            const frame = parsed.data;
            if (frame.error)
              throw new InstallFailure(
                /not found|does not exist/i.test(frame.error)
                  ? 'MODEL_INSTALL_NOT_FOUND'
                  : 'MODEL_INSTALL_FAILED',
              );
            if (frame.status === 'success') {
              success = true;
              break;
            }
            if (frame.digest && !layers.has(frame.digest) && layers.size >= settings.maxLayers)
              throw new InstallFailure('MODEL_INSTALL_INVALID_RESPONSE');
            if (frame.digest) {
              const previous = layers.get(frame.digest);
              layers.set(frame.digest, {
                total: frame.total ?? previous?.total ?? 0,
                completed: frame.completed ?? previous?.completed ?? 0,
              });
            }
            let total = 0;
            let downloaded = 0;
            for (const layer of layers.values()) {
              total += layer.total;
              downloaded += Math.min(layer.completed, layer.total);
            }
            last = {
              type: 'progress',
              stage:
                frame.status?.startsWith('verifying') || frame.status === 'writing manifest'
                  ? 'verifying'
                  : 'downloading',
              completed: downloaded,
              total,
            };
            await send(last);
          }
          if (!success) throw new InstallFailure('MODEL_INSTALL_INVALID_RESPONSE');
          last = { ...last, stage: 'verifying' };
          await send(last);
          metadata = await show();
          if (metadata === null) throw new InstallFailure('MODEL_INSTALL_VERIFY_FAILED');
        }
        completed = true;
        clearTimeout(timer);
        await terminalAudit(req, {
          ...event,
          outcome: 'success',
          metadata: { ...event.metadata, alreadyInstalled },
        });
        await send({
          type: 'complete',
          model: data.model,
          capabilities: capabilitiesFromMetadata(metadata),
          alreadyInstalled,
        });
        res.end();
      } catch (error) {
        let code: ModelInstallCode = 'MODEL_INSTALL_FAILED';
        if (error instanceof InstallFailure) code = error.code;
        if (controller.signal.aborted)
          code = timedOut ? 'MODEL_INSTALL_TIMEOUT' : 'MODEL_INSTALL_CANCELLED';
        if (pending && !completed)
          await terminalAudit(req, {
            ...event,
            outcome: 'failure',
            metadata: { ...event.metadata, code },
          });
        if (!res.destroyed) {
          if (res.headersSent) res.end(JSON.stringify({ type: 'error', code }) + '\n');
          else res.status(500).json({ code });
        }
      } finally {
        clearTimeout(timer);
        clearInterval(heartbeat);
        controller.abort();
        res.off('close', cancel);
        req.off('aborted', cancel);
        if (key && acquired) {
          const remaining = (active.get(key) ?? 1) - 1;
          if (remaining) active.set(key, remaining);
          else active.delete(key);
        }
      }
    },
  };
}
