import { AxiosError } from 'axios';
import {
  modelSettingsSchema,
  buildModelProviderWrite,
  buildModelUpdateWrite,
  buildModelDisableWrite,
  buildModelRemoveWrite,
  getModelSettingsError,
} from './modelSettings';
import { endpointSchema } from './config';

describe('model settings contract', () => {
  it('writes a single provider without replacing other providers or submitting blank credentials', () => {
    const result = buildModelProviderWrite(
      {
        name: 'ANM.Vision',
        baseURL: 'http://127.0.0.1:8001/v1',
        apiKey: '',
        modelConnection: 'vllm',
        fetchModels: false,
        models: [{ id: 'Qwen/Qwen2.5-VL-7B-Instruct', capabilities: ['text', 'vision'] }],
      },
      'profile:2',
    );
    expect(result.expectedRevision).toBe('profile:2');
    expect(result.ops).toEqual([
      {
        op: 'upsertEntry',
        fieldPath: 'endpoints.custom',
        entry: {
          name: 'ANM.Vision',
          baseURL: 'http://127.0.0.1:8001/v1',
          modelConnection: 'vllm',
          models: { default: ['Qwen/Qwen2.5-VL-7B-Instruct'], fetch: false },
          modelCapabilities: { 'Qwen/Qwen2.5-VL-7B-Instruct': ['text', 'vision'] },
        },
      },
    ]);
  });

  it('adds new capabilities without changing an older endpoint’s default behavior', () => {
    const value = {
      name: 'Local Models',
      apiKey: 'local',
      baseURL: 'http://localhost:8000/v1',
      models: { default: ['Qwen/Qwen3-8B'] },
    };
    expect(endpointSchema.parse(value).modelCapabilities).toBeUndefined();
    expect(
      endpointSchema.parse({
        ...value,
        modelConnection: 'ollama',
        modelCapabilities: { 'Qwen/Qwen3-8B': ['text'] },
      }).modelConnection,
    ).toBe('ollama');
    expect(
      endpointSchema.safeParse({
        ...value,
        modelCapabilities: { 'Qwen/Qwen3-8B': ['unsupported-category'] },
      }).success,
    ).toBe(false);
  });

  it('accepts redacted credentials without filling the password back into the editor', () => {
    const value = modelSettingsSchema.parse({
      layers: [],
      resolved: {
        endpoints: {
          custom: [
            {
              name: 'Ollama',
              baseURL: 'http://localhost:11434/v1',
              apiKeyPreview: '********',
              models: { default: ['qwen3:8b'] },
            },
          ],
        },
      },
    });
    expect(value.resolved.endpoints?.custom?.[0].apiKey).toBeUndefined();
  });

  it('maps failures without returning arbitrary provider or server diagnostics', () => {
    const failure = new AxiosError('Bearer sensitive-secret');
    expect(getModelSettingsError(failure)).toBe('unavailable');
    expect(getModelSettingsError(new Error('raw private exception'))).toBe('unavailable');
  });
});

it('updates only the selected model and preserves sibling metadata, options and credentials', () => {
  const provider = {
    name: 'Shared',
    baseURL: 'http://localhost:8000/v1',
    apiKey: 'redacted-reference',
    models: {
      default: ['selected', { name: 'sibling', description: 'Keep this' }],
      userIdQuery: true,
    },
    headers: { 'X-Route': 'keep' },
    modelCapabilities: { selected: ['vision'], sibling: ['embedding'] },
  };
  const parsed = modelSettingsSchema.parse({
    layers: [],
    resolved: { endpoints: { custom: [provider] } },
  }).resolved.endpoints!.custom![0];
  const write = buildModelUpdateWrite(
    parsed,
    'selected',
    'changed',
    ['speech-recognition'],
    'base:4',
  );
  expect(write.expectedRevision).toBe('base:4');
  expect(write.ops[0]).toMatchObject({
    entry: {
      models: {
        default: ['changed', { name: 'sibling', description: 'Keep this' }],
        userIdQuery: true,
      },
      headers: { 'X-Route': 'keep' },
      modelCapabilities: { changed: ['speech-recognition'], sibling: ['embedding'] },
    },
  });
  expect(write.ops[0]).not.toHaveProperty('entry.apiKey');
  expect(write.ops[0]).not.toHaveProperty('entry.modelCapabilities.selected');
  expect(
    buildModelUpdateWrite(parsed, 'selected', 'selected', undefined, 'base:4').ops[0],
  ).toMatchObject({
    entry: { modelCapabilities: { selected: ['vision'], sibling: ['embedding'] } },
  });
});

it('disables and enables individual models without removing the endpoint or its last default', () => {
  const provider = {
    name: 'Ollama',
    baseURL: 'http://localhost:11434/v1',
    apiKey: 'stored-secret',
    models: { default: ['qwen2.5:3b', 'sibling'], fetch: true, disabled: ['older'] },
  };
  const result = buildModelDisableWrite(provider, 'qwen2.5:3b', true, 'base:7');
  expect(result).toMatchObject({
    expectedRevision: 'base:7',
    ops: [
      {
        op: 'upsertEntry',
        fieldPath: 'endpoints.custom',
        entry: {
          name: 'Ollama',
          models: {
            default: ['qwen2.5:3b', 'sibling'],
            fetch: true,
            disabled: ['older', 'qwen2.5:3b'],
          },
        },
      },
    ],
  });
  expect(result.ops[0]).not.toHaveProperty('entry.apiKey');
  expect(provider.models.disabled).toEqual(['older']);
  expect(buildModelDisableWrite(provider, 'older', false, 'base:7').ops[0]).toMatchObject({
    entry: { models: { disabled: [] } },
  });
  const last = { ...provider, models: { default: ['last'] } };
  expect(buildModelDisableWrite(last, 'last', true, 'base:7').ops[0]).toMatchObject({
    entry: { models: { default: ['last'], disabled: ['last'] } },
  });
});

it('hides only the selected model and allows it to be added again', () => {
  const provider = {
    name: 'Ollama',
    baseURL: 'http://localhost:11434/v1',
    apiKey: 'secret',
    models: { default: ['selected', 'sibling'], fetch: true, removed: ['older'] },
  };
  const result = buildModelRemoveWrite(provider, 'selected', 'base:8');
  expect(result).toMatchObject({
    expectedRevision: 'base:8',
    ops: [
      {
        op: 'upsertEntry',
        fieldPath: 'endpoints.custom',
        entry: {
          name: 'Ollama',
          models: { default: ['selected', 'sibling'], fetch: true, removed: ['older', 'selected'] },
        },
      },
    ],
  });
  expect(result.ops[0]).not.toHaveProperty('entry.apiKey');
  expect(provider.models.removed).toEqual(['older']);
  expect(
    buildModelUpdateWrite(
      { ...provider, models: { ...provider.models, removed: ['older', 'selected'] } },
      'selected',
      'selected',
      undefined,
      'base:9',
    ).ops[0],
  ).toMatchObject({ entry: { models: { removed: ['older'] } } });
});
