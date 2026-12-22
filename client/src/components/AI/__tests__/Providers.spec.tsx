import { AxiosError, AxiosHeaders } from 'axios';
import userEvent from '@testing-library/user-event';
import { dataService, installModel } from 'librechat-data-provider';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import type { ModelMetadataResponse } from 'librechat-data-provider';
import Providers, { providerToDraft } from '../Providers';

jest.mock('librechat-data-provider', () => ({
  ...jest.requireActual('librechat-data-provider'),
  installModel: jest.fn(),
  dataService: {
    getModelSettingsCapabilities: jest.fn(),
    getModelSettings: jest.fn(),
    updateModelSettings: jest.fn(),
    detectModelMetadata: jest.fn(),
  },
}));

const mockCatalog = {
  data: {},
  isLoading: false,
  isError: false,
  isFetching: false,
  refetch: jest.fn(),
};
jest.mock('~/data-provider/Endpoints/models', () => ({ useModelCatalog: () => mockCatalog }));

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string) => key,
  useAuthContext: () => ({ user: { id: 'admin' } }),
}));

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    logger: { log: console.log, warn: console.warn, error: jest.fn() },
  });
  return render(
    <QueryClientProvider client={client}>
      <Providers />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(dataService.detectModelMetadata).mockImplementation(async (request) => ({
    models: request.models.map((id) => ({ id, capabilities: ['text'], status: 'ready' })),
  }));
  jest.mocked(dataService.getModelSettingsCapabilities).mockResolvedValue(['manage:configs']);
  jest.mocked(dataService.getModelSettings).mockResolvedValue({
    layers: [
      { principalType: 'role', principalId: '__base__', revision: 'base:3', isActive: true },
    ],
    resolved: {
      endpoints: {
        custom: [
          {
            name: 'Local',
            baseURL: 'http://localhost:8000/v1',
            models: { default: ['Qwen/Qwen3-8B'], fetch: false },
            headers: { 'X-Custom': 'keep' },
          },
        ],
      },
    },
  });
});

it('hides editing from users without configuration permission', async () => {
  jest.mocked(dataService.getModelSettingsCapabilities).mockResolvedValue([]);
  setup();
  await screen.findByText('com_ai_models_empty');
  expect(screen.queryByRole('button', { name: 'com_ai_add_models' })).not.toBeInTheDocument();
  expect(dataService.getModelSettings).not.toHaveBeenCalled();
});

it('preserves options, omits unchanged credentials and captures the edit revision', async () => {
  const save = jest.mocked(dataService.updateModelSettings).mockResolvedValue(undefined);
  setup();
  await screen.findByText('com_ai_metadata_reported');
  await userEvent.setup().click(await screen.findByRole('button', { name: 'com_ai_model_edit' }));
  expect(screen.queryByLabelText('com_ai_provider_key')).not.toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole('button', { name: 'com_ui_save' }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  const write = save.mock.calls[0][0];
  expect(write.expectedRevision).toBe('base:3');
  expect(write.ops[0]).toMatchObject({
    op: 'upsertEntry',
    entry: { headers: { 'X-Custom': 'keep' }, models: { default: ['Qwen/Qwen3-8B'] } },
  });
  expect(write.ops[0]).not.toHaveProperty('entry.apiKey');
  await screen.findByText('com_ai_provider_saved');
});

it('requires credential confirmation before moving a provider and reports conflicts safely', async () => {
  const error = new AxiosError('private server diagnostic');
  error.response = {
    status: 409,
    data: {},
    statusText: 'Conflict',
    headers: {},
    config: { headers: new AxiosHeaders() },
  };
  const save = jest.mocked(dataService.updateModelSettings).mockRejectedValue(error);
  setup();
  const user = userEvent.setup();
  await screen.findByText('com_ai_metadata_reported');
  await user.click(await screen.findByRole('button', { name: 'com_ai_model_edit' }));
  await user.click(screen.getByRole('button', { name: 'com_ai_provider_edit' }));
  expect(screen.queryByLabelText('com_ai_provider_model_id')).not.toBeInTheDocument();
  const address = screen.getByLabelText('com_ai_provider_address');
  await user.clear(address);
  await user.type(address, 'http://localhost:8001/v1');
  await user.click(screen.getByRole('button', { name: 'com_ui_save' }));
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByRole('alert')).toHaveTextContent('com_ai_provider_key_required');
  await user.type(screen.getByLabelText('com_ai_provider_key'), 'replacement-test-key');
  await user.click(screen.getByRole('button', { name: 'com_ui_save' }));
  await screen.findByText('com_ai_provider_conflict');
  expect(screen.queryByText('private server diagnostic')).not.toBeInTheDocument();
});

it('filters individual models and retains category navigation', async () => {
  setup();
  await screen.findByRole('button', { name: 'com_ai_model_edit' });
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('com_ai_search_models'), 'Qwen3');
  expect(screen.getByRole('rowheader')).toHaveTextContent('Qwen/Qwen3-8B');
  await user.clear(screen.getByLabelText('com_ai_search_models'));
  await user.type(screen.getByLabelText('com_ai_search_models'), 'no-matching-model');
  expect(screen.queryByRole('rowheader')).not.toBeInTheDocument();
  expect(screen.getByRole('navigation', { name: 'com_ai_categories' })).toBeInTheDocument();
});

it('does not ask for manual categories when adding models', async () => {
  const save = jest.mocked(dataService.updateModelSettings).mockResolvedValue(undefined);
  setup();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'com_ai_add_models' }));
  await user.click(screen.getByRole('button', { name: 'com_ai_new_connection' }));
  await user.type(screen.getByLabelText('com_ai_provider_name'), 'Audio server');
  await user.click(screen.getByLabelText('com_ai_provider_no_auth'));
  await user.type(screen.getByLabelText('com_ai_provider_model_id'), 'opaque-audio-alias');
  expect(screen.queryByLabelText('com_ai_category_stt')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'com_ui_save' }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  expect(save.mock.calls[0][0].ops[0]).toMatchObject({ entry: { modelCapabilities: {} } });
});

it('uses server-reported capabilities instead of the alias name', async () => {
  jest.mocked(dataService.detectModelMetadata).mockImplementation(async (request) => ({
    models: request.models.map((id) => ({ id, capabilities: ['embedding'], status: 'ready' })),
  }));
  setup();
  await screen.findByText('com_ai_metadata_reported');
  expect(screen.getByRole('region', { name: 'com_ai_category_embedding' })).toHaveTextContent(
    'Qwen/Qwen3-8B',
  );
  expect(screen.queryByRole('region', { name: 'com_ai_category_text' })).not.toBeInTheDocument();
});

it('opens one selected model and preserves the other models when saving', async () => {
  const settings = jest.mocked(dataService.getModelSettings);
  settings.mockResolvedValue({
    layers: [
      { principalType: 'role', principalId: '__base__', revision: 'base:9', isActive: true },
    ],
    resolved: {
      endpoints: {
        custom: [
          {
            name: 'Shared',
            baseURL: 'http://localhost:8000/v1',
            models: { default: ['selected-alias', 'sibling-alias'] },
            modelCapabilities: { 'sibling-alias': ['embedding'] },
          },
        ],
      },
    },
  });
  const save = jest.mocked(dataService.updateModelSettings).mockResolvedValue(undefined);
  setup();
  await screen.findAllByText('com_ai_metadata_reported');
  const row = screen.getByRole('row', { name: /selected-alias/ });
  await userEvent.setup().click(within(row).getByRole('button', { name: 'com_ai_model_edit' }));
  const dialog = screen.getByRole('dialog', { name: 'com_ai_model_edit' });
  expect(within(dialog).getAllByLabelText('com_ai_provider_model_id')).toHaveLength(1);
  expect(dialog).not.toHaveTextContent('sibling-alias');
  expect(within(dialog).queryByLabelText('com_ai_provider_key')).not.toBeInTheDocument();
  await userEvent.setup().click(within(dialog).getByRole('button', { name: 'com_ui_save' }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  expect(save.mock.calls[0][0]).toMatchObject({
    expectedRevision: 'base:9',
    ops: [
      {
        entry: {
          models: { default: ['selected-alias', 'sibling-alias'] },
          modelCapabilities: { 'sibling-alias': ['embedding'], 'selected-alias': ['text'] },
        },
      },
    ],
  });
});

it('does not save after closing a model while metadata is still loading', async () => {
  const save = jest.mocked(dataService.updateModelSettings).mockResolvedValue(undefined);
  setup();
  await screen.findByText('com_ai_metadata_reported');
  let finish: (value: ModelMetadataResponse) => void = () => undefined;
  const pending = new Promise<ModelMetadataResponse>((resolve) => {
    finish = resolve;
  });
  jest.mocked(dataService.detectModelMetadata).mockReturnValue(pending);
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'com_ai_model_edit' }));
  await user.click(screen.getByRole('button', { name: 'com_ui_save' }));
  await user.click(screen.getByRole('button', { name: 'com_ui_close' }));
  await act(async () => {
    finish({ models: [{ id: 'Qwen/Qwen3-8B', capabilities: ['text'], status: 'ready' }] });
    await pending;
  });
  expect(save).not.toHaveBeenCalled();
});

it('retries server capability detection when Refresh models is clicked', async () => {
  const detect = jest.mocked(dataService.detectModelMetadata);
  detect.mockImplementation(async (request) => ({
    models: request.models.map((id) => ({ id, capabilities: [], status: 'unsupported' })),
  }));
  setup();
  await waitFor(() => expect(dataService.detectModelMetadata).toHaveBeenCalledTimes(1));
  const refresh = screen.getByRole('button', { name: 'com_ai_models_refresh' });
  await waitFor(() => expect(refresh).toBeEnabled());
  detect.mockImplementation(async (request) => ({
    models: request.models.map((id) => ({ id, capabilities: ['text'], status: 'ready' })),
  }));
  await userEvent.setup().click(refresh);
  await screen.findByText('com_ai_metadata_reported');
  expect(dataService.detectModelMetadata).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('region', { name: 'com_ai_category_text' })).toHaveTextContent(
    'Qwen/Qwen3-8B',
  );
});

it('keeps an older Ollama connection on the Ollama runtime when editing it', () => {
  expect(
    providerToDraft({
      name: 'Ollama',
      baseURL: 'http://localhost:11434/v1',
      models: { default: ['llama3.2:3b'] },
    }).modelConnection,
  ).toBe('ollama');
});

it('shows missing Ollama models as unavailable and installs them on request', async () => {
  jest.mocked(dataService.getModelSettings).mockResolvedValue({
    layers: [
      { principalType: 'role', principalId: '__base__', revision: 'base:3', isActive: true },
    ],
    resolved: {
      endpoints: {
        custom: [
          {
            name: 'Ollama',
            baseURL: 'http://localhost:11434/v1',
            models: { default: ['qwen2.5:3b'] },
          },
        ],
      },
    },
  });
  jest.mocked(dataService.detectModelMetadata).mockResolvedValue({
    models: [{ id: 'qwen2.5:3b', capabilities: [], status: 'not-installed' }],
  });
  jest.mocked(installModel).mockResolvedValue({
    type: 'complete',
    model: 'qwen2.5:3b',
    capabilities: ['text'],
    alreadyInstalled: false,
  });
  setup();
  await screen.findByText('com_ai_model_not_available');
  expect(screen.queryByText('com_ai_metadata_unknown')).not.toBeInTheDocument();
  await userEvent.setup().click(screen.getByRole('button', { name: 'com_ai_install_button' }));
  await screen.findByText('com_ai_install_complete');
  expect(installModel).toHaveBeenCalledWith(
    { connection: 'Ollama', model: 'qwen2.5:3b' },
    expect.any(AbortSignal),
    expect.any(Function),
  );
});

it('automatically installs a new Ollama model after saving its configuration', async () => {
  jest.mocked(dataService.getModelSettings).mockResolvedValue({
    layers: [
      { principalType: 'role', principalId: '__base__', revision: 'base:3', isActive: true },
    ],
    resolved: {
      endpoints: {
        custom: [
          {
            name: 'Ollama',
            baseURL: 'http://localhost:11434/v1',
            models: { default: ['llama3.2:3b'] },
          },
        ],
      },
    },
  });
  jest.mocked(dataService.updateModelSettings).mockResolvedValue(undefined);
  jest.mocked(installModel).mockResolvedValue({
    type: 'complete',
    model: 'qwen2.5:3b',
    capabilities: ['text'],
    alreadyInstalled: false,
  });
  setup();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'com_ai_add_models' }));
  await user.type(screen.getByLabelText('com_ai_provider_model_id'), 'qwen2.5:3b');
  await user.click(screen.getByRole('button', { name: 'com_ai_install_and_add' }));
  await screen.findByText('com_ai_install_complete');
  expect(dataService.updateModelSettings).toHaveBeenCalled();
  expect(installModel).toHaveBeenCalledWith(
    { connection: 'Ollama', model: 'qwen2.5:3b' },
    expect.any(AbortSignal),
    expect.any(Function),
  );
});

it('cancels an active installation without reopening its dialog', async () => {
  jest.mocked(dataService.getModelSettings).mockResolvedValue({
    layers: [
      { principalType: 'role', principalId: '__base__', revision: 'base:3', isActive: true },
    ],
    resolved: {
      endpoints: {
        custom: [
          {
            name: 'Ollama',
            baseURL: 'http://localhost:11434/v1',
            models: { default: ['qwen2.5:3b'] },
          },
        ],
      },
    },
  });
  jest.mocked(dataService.detectModelMetadata).mockResolvedValue({
    models: [{ id: 'qwen2.5:3b', capabilities: [], status: 'not-installed' }],
  });
  let transferSignal: AbortSignal | undefined;
  jest.mocked(installModel).mockImplementation(
    (_input, signal) =>
      new Promise((_resolve, reject) => {
        transferSignal = signal;
        signal.addEventListener('abort', () => reject(new Error('cancelled')), { once: true });
      }),
  );
  setup();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'com_ai_install_button' }));
  await user.click(await screen.findByRole('button', { name: 'com_ai_install_cancel' }));
  expect(transferSignal?.aborted).toBe(true);
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await screen.findByText('com_ai_model_not_available');
});

it('disables only the selected row and preserves the connection and sibling', async () => {
  jest.mocked(dataService.getModelSettings).mockResolvedValue({
    layers: [
      { principalType: 'role', principalId: '__base__', revision: 'base:9', isActive: true },
    ],
    resolved: {
      endpoints: {
        custom: [
          {
            name: 'Shared',
            baseURL: 'http://localhost:8000/v1',
            models: { default: ['selected', 'sibling'], fetch: true },
            headers: { 'X-Route': 'keep' },
          },
        ],
      },
    },
  });
  const save = jest.mocked(dataService.updateModelSettings).mockResolvedValue(undefined);
  setup();
  await screen.findAllByText('com_ai_metadata_reported');
  const row = screen.getByRole('row', { name: /selected/ });
  const user = userEvent.setup();
  const disable = within(row).getByRole('button', { name: 'com_ai_model_disable' });
  await waitFor(() => expect(disable).toBeEnabled());
  await user.click(disable);
  const dialog = screen.getByRole('dialog', { name: 'com_ai_model_disable' });
  await user.click(within(dialog).getByRole('button', { name: 'com_ai_model_disable' }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  expect(save.mock.calls[0][0]).toMatchObject({
    expectedRevision: 'base:9',
    ops: [
      {
        op: 'upsertEntry',
        fieldPath: 'endpoints.custom',
        entry: {
          name: 'Shared',
          models: { default: ['selected', 'sibling'], fetch: true, disabled: ['selected'] },
          headers: { 'X-Route': 'keep' },
        },
      },
    ],
  });
});

it('removes one model from the catalogue while retaining its connection and sibling', async () => {
  const provider = {
    name: 'Shared',
    baseURL: 'http://localhost:8000/v1',
    models: { default: ['selected', 'sibling'], fetch: true },
  };
  const config = {
    layers: [
      { principalType: 'role', principalId: '__base__', revision: 'base:9', isActive: true },
    ],
    resolved: { endpoints: { custom: [provider] } },
  };
  jest.mocked(dataService.getModelSettings).mockResolvedValue(config);
  const save = jest.mocked(dataService.updateModelSettings).mockImplementation(async () => {
    jest.mocked(dataService.getModelSettings).mockResolvedValue({
      ...config,
      resolved: {
        endpoints: {
          custom: [{ ...provider, models: { ...provider.models, removed: ['selected'] } }],
        },
      },
    });
  });
  setup();
  await screen.findAllByText('com_ai_metadata_reported');
  const row = screen.getByRole('row', { name: /selected/ });
  const user = userEvent.setup();
  await user.click(within(row).getByRole('button', { name: 'com_ai_model_remove' }));
  const dialog = screen.getByRole('dialog', { name: 'com_ai_model_remove' });
  await user.click(within(dialog).getByRole('button', { name: 'com_ai_model_remove' }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  expect(save.mock.calls[0][0]).toMatchObject({
    expectedRevision: 'base:9',
    ops: [
      {
        op: 'upsertEntry',
        fieldPath: 'endpoints.custom',
        entry: {
          name: 'Shared',
          models: { default: ['selected', 'sibling'], fetch: true, removed: ['selected'] },
        },
      },
    ],
  });
  await waitFor(() =>
    expect(screen.queryByRole('row', { name: /selected/ })).not.toBeInTheDocument(),
  );
  expect(screen.getByRole('row', { name: /sibling/ })).toBeInTheDocument();
});
