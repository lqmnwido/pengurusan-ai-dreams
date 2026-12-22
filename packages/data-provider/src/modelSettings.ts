import { z } from 'zod';
import { isAxiosError } from 'axios';
import type { ModelCapability, ModelConnection } from './modelCapabilities';
import { endpointSchema } from './config';

/** Projection of the existing redacted config-resolution API used by the model editor. */
export const modelSettingsSchema = z.object({
  layers: z.array(
    z.object({
      principalType: z.string(),
      principalId: z.string(),
      revision: z.string(),
      isActive: z.boolean(),
    }),
  ),
  resolved: z.object({
    endpoints: z
      .object({
        custom: z.array(endpointSchema.partial({ apiKey: true })).optional(),
      })
      .optional(),
  }),
});

export const modelSettingsCapabilitiesSchema = z.object({ capabilities: z.array(z.string()) });
export type ModelSettings = z.infer<typeof modelSettingsSchema>;
export type ModelProvider = NonNullable<
  NonNullable<ModelSettings['resolved']['endpoints']>['custom']
>[number];

export type ModelProviderDraft = {
  name: string;
  baseURL: string;
  apiKey: string;
  modelConnection: ModelConnection;
  fetchModels: boolean;
  models: { id: string; capabilities: ModelCapability[] }[];
};

export type ModelSettingsChange =
  | { op: 'upsertEntry'; fieldPath: 'endpoints.custom'; entry: ModelProvider }
  | { op: 'tombstone'; fieldPath: string };

export type ModelSettingsWrite = { expectedRevision: string; ops: ModelSettingsChange[] };

export const modelSettingsReceiptSchema = z.object({
  applied: z.array(z.object({})),
  skipped: z.array(z.object({})),
  ignored: z.array(z.object({})).optional(),
});

export class ModelSettingsPartialError extends Error {}

export function getModelSettingsError(
  error: unknown,
): 'forbidden' | 'conflict' | 'invalid' | 'partial' | 'unavailable' {
  if (error instanceof ModelSettingsPartialError) return 'partial';
  if (!isAxiosError(error)) return 'unavailable';
  if (error.response?.status === 403 || error.response?.status === 401) return 'forbidden';
  if (error.response?.status === 409) return 'conflict';
  if (error.response?.status === 400 || error.response?.status === 422) return 'invalid';
  return 'unavailable';
}

/** Replace one provider, retaining its other options and omitting unchanged credentials. */
export function buildModelProviderWrite(
  draft: ModelProviderDraft,
  expectedRevision: string,
  original?: ModelProvider,
): ModelSettingsWrite {
  const entry: ModelProvider = {
    ...original,
    name: draft.name.trim(),
    baseURL: draft.baseURL.trim(),
    modelConnection: draft.modelConnection,
    models: {
      ...original?.models,
      default: draft.models.map((model) => model.id.trim()),
      fetch: draft.fetchModels,
    },
    modelCapabilities: Object.fromEntries(
      draft.models
        .filter((model) => model.capabilities.length)
        .map((model) => [model.id.trim(), model.capabilities]),
    ),
  };
  delete entry.apiKey;
  delete entry.apiKeyPreview;
  if (draft.apiKey.trim()) entry.apiKey = draft.apiKey.trim();
  return {
    expectedRevision,
    ops: [{ op: 'upsertEntry', fieldPath: 'endpoints.custom', entry }],
  };
}

/** Update one model without rewriting its connection or sibling models. */
export function buildModelUpdateWrite(
  provider: ModelProvider,
  selectedId: string,
  id: string,
  capabilities: ModelCapability[] | undefined,
  expectedRevision: string,
): ModelSettingsWrite {
  const entry: ModelProvider = {
    ...provider,
    models: {
      ...provider.models,
      ...(provider.models.removed
        ? {
            removed: provider.models.removed.filter(
              (model) => model !== selectedId && model !== id,
            ),
          }
        : {}),
      default: provider.models.default.map((model) => {
        const current = typeof model === 'string' ? model : model.name;
        if (current !== selectedId) return model;
        return typeof model === 'string' ? id : { ...model, name: id };
      }),
    },
    modelCapabilities: { ...provider.modelCapabilities },
  };
  if (
    !provider.models.default.some(
      (model) => (typeof model === 'string' ? model : model.name) === selectedId,
    )
  )
    entry.models.default.push(id);
  if (entry.modelCapabilities) {
    if (selectedId !== id || capabilities) delete entry.modelCapabilities[selectedId];
    if (capabilities?.length) entry.modelCapabilities[id] = capabilities;
  }
  delete entry.apiKey;
  delete entry.apiKeyPreview;
  return { expectedRevision, ops: [{ op: 'upsertEntry', fieldPath: 'endpoints.custom', entry }] };
}

/** Toggle one model while preserving discovery, sibling models and stored credentials. */
export function buildModelDisableWrite(
  provider: ModelProvider,
  model: string,
  disabled: boolean,
  expectedRevision: string,
): ModelSettingsWrite {
  const ids = new Set(provider.models.disabled ?? []);
  if (disabled) ids.add(model);
  else ids.delete(model);
  const entry: ModelProvider = {
    ...provider,
    models: { ...provider.models, disabled: [...ids] },
  };
  delete entry.apiKey;
  delete entry.apiKeyPreview;
  return { expectedRevision, ops: [{ op: 'upsertEntry', fieldPath: 'endpoints.custom', entry }] };
}

/** Hide one model from the application without deleting it from the runtime. */
export function buildModelRemoveWrite(
  provider: ModelProvider,
  model: string,
  expectedRevision: string,
): ModelSettingsWrite {
  const entry: ModelProvider = {
    ...provider,
    models: {
      ...provider.models,
      removed: [...new Set([...(provider.models.removed ?? []), model])],
    },
  };
  delete entry.apiKey;
  delete entry.apiKeyPreview;
  return { expectedRevision, ops: [{ op: 'upsertEntry', fieldPath: 'endpoints.custom', entry }] };
}
