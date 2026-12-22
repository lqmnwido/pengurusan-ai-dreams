import { extractEnvVariable, resolveModelConnection } from 'librechat-data-provider';
import type { ModelConnection } from 'librechat-data-provider';
import type { AppConfig } from '@librechat/data-schemas';
import type { ServedCustomEndpoint } from '~/endpoints/custom/config';
import type { GetAppConfigOptions } from '~/app/service';
import type { AdminConfigDeps } from './config';
import type { ServerRequest } from '~/types';
import { isServedCustomEndpoint } from '~/endpoints/custom/config';
import { resolveConfigSecret } from './secrets';
import { resolveHeaders } from '~/utils/env';
import { getCapabilityUser } from './config';

export interface ModelConnectionDeps {
  getAppConfig: (options: GetAppConfigOptions) => Promise<AppConfig>;
  hasCapability: NonNullable<AdminConfigDeps['hasCapability']>;
}

type ModelServerResult =
  | { ok: false; status: number; code: string }
  | { ok: true; userProvided: true; config: AppConfig }
  | {
      ok: true;
      userProvided: false;
      config: AppConfig;
      headers: Record<string, string>;
      apiURL: string;
      rootURL: string;
      runtime: ModelConnection;
    };

/** Resolve only a saved, authorized connection; browser-supplied URLs and credentials are never used. */
export async function resolveModelServer(
  deps: ModelConnectionDeps,
  req: ServerRequest,
  name: string,
): Promise<ModelServerResult> {
  const user = getCapabilityUser(req);
  if (!user || !(await deps.hasCapability(user, 'manage:configs')))
    return { ok: false as const, status: 403, code: 'MODEL_DETECTION_FORBIDDEN' };
  const config = await deps.getAppConfig({
    tenantId: user.tenantId,
    bypassOverrideCache: true,
    skipRuntimeAugmentation: true,
    failClosed: true,
  });
  const provider = config.endpoints?.custom?.find(
    (entry) => entry.name?.toLowerCase() === name.toLowerCase(),
  );
  if (
    !provider ||
    !isServedCustomEndpoint(provider) ||
    (provider.tenantId && user.tenantId && provider.tenantId !== user.tenantId)
  )
    return { ok: false as const, status: 404, code: 'MODEL_CONNECTION_NOT_FOUND' };
  return configuredModelServer(provider, req, config);
}

export function configuredModelServer(
  provider: ServedCustomEndpoint,
  req: ServerRequest,
  config: AppConfig,
): ModelServerResult {
  const address = extractEnvVariable(provider.baseURL);
  const key = resolveConfigSecret(provider.apiKey) ?? '';
  if (address === 'user_provided' || key === 'user_provided')
    return { ok: true as const, userProvided: true as const, config };
  let baseURL: URL;
  try {
    baseURL = new URL(address);
  } catch {
    return { ok: false as const, status: 400, code: 'MODEL_CONNECTION_INVALID' };
  }
  if (
    !['http:', 'https:'].includes(baseURL.protocol) ||
    baseURL.username ||
    baseURL.password ||
    baseURL.search ||
    baseURL.hash
  )
    return { ok: false as const, status: 400, code: 'MODEL_CONNECTION_INVALID' };
  const headers = resolveHeaders({
    headers: provider.headers,
    user: req.user,
    stripUnresolved: true,
  });
  if (!Object.keys(headers).some((header) => header.toLowerCase() === 'authorization') && key)
    headers.Authorization = `Bearer ${key}`;
  const apiURL = baseURL.href.replace(/\/+$/, '');
  return {
    ok: true as const,
    userProvided: false as const,
    config,
    headers,
    apiURL,
    rootURL: apiURL.replace(/\/v1$/, ''),
    runtime: resolveModelConnection(provider),
  };
}
