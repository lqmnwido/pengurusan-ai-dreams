import userEvent from '@testing-library/user-event';
import { dataService } from 'librechat-data-provider';
import { render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ApiService } from 'librechat-data-provider';
import Services from '../Services';

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string) => key,
  useAuthContext: () => ({ user: { id: 'owner', role: 'ADMIN' } }),
  useHasAccess: () => true,
}));
let mockRole = {
  isLoading: false,
  isError: false,
  error: null as unknown,
  data: { permissions: { AGENTS: { CREATE: true } } },
  refetch: jest.fn(),
};

jest.mock('~/data-provider', () => ({
  useGetRole: () => mockRole,
  useListAgentsQuery: () => ({
    isLoading: false,
    isError: false,
    data: { data: [{ id: 'agent_example', name: 'Example assistant' }] },
    refetch: jest.fn(),
  }),
}));
jest.mock('librechat-data-provider', () => ({
  ...jest.requireActual('librechat-data-provider'),
  dataService: {
    getApiServices: jest.fn(),
    saveApiService: jest.fn(),
    publishApiService: jest.fn(),
  },
}));
const service: ApiService = {
  id: 'b1f37481-9ec7-4e97-99f7-740a0e40e25a',
  revision: 1,
  draft: { name: 'Translation', agentId: 'agent_example', method: 'POST', slug: 'translate' },
  published: null,
};
function setup() {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
          logger: { log: console.log, warn: console.warn, error: jest.fn() },
        })
      }
    >
      <Services />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  jest.clearAllMocks();
  mockRole = {
    isLoading: false,
    isError: false,
    error: null,
    data: { permissions: { AGENTS: { CREATE: true } } },
    refetch: jest.fn(),
  };
  jest.mocked(dataService.getApiServices).mockResolvedValue([]);
  Object.defineProperty(globalThis.crypto, 'randomUUID', {
    configurable: true,
    value: () => service.id,
  });
});
it('saves the agent, method and route as a draft before publishing', async () => {
  jest.mocked(dataService.saveApiService).mockImplementation(async () => {
    jest.mocked(dataService.getApiServices).mockResolvedValue([service]);
    return service;
  });
  jest.mocked(dataService.publishApiService).mockImplementation(async () => {
    const result = { ...service, revision: 2, published: service.draft };
    jest.mocked(dataService.getApiServices).mockResolvedValue([result]);
    return result;
  });
  setup();
  const user = userEvent.setup();
  const form = await screen.findByRole('form', { name: 'com_ai_service_draft' });
  await user.type(within(form).getByLabelText('com_ai_service_name'), 'Translation');
  await user.selectOptions(within(form).getByLabelText('com_ai_agents'), 'agent_example');
  await user.selectOptions(within(form).getByLabelText('com_ai_service_method'), 'GET');
  await user.type(within(form).getByLabelText('com_ai_service_slug'), 'translate');
  await user.click(within(form).getByRole('button', { name: 'com_ai_service_save_draft' }));
  await waitFor(() =>
    expect(dataService.saveApiService).toHaveBeenCalledWith(service.id, {
      revision: 0,
      draft: { ...service.draft, method: 'GET' },
    }),
  );
  expect(dataService.publishApiService).not.toHaveBeenCalled();
  await user.click(await screen.findByRole('button', { name: 'com_ai_service_publish' }));
  await waitFor(() =>
    expect(dataService.publishApiService).toHaveBeenCalledWith(service.id, 1, true),
  );
  expect(screen.queryByRole('link', { name: 'com_ai_test_model' })).not.toBeInTheDocument();
});
it('keeps a failed draft available for correction without publishing it', async () => {
  jest.mocked(dataService.saveApiService).mockRejectedValue(new Error('private diagnostic'));
  setup();
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('com_ai_service_name'), 'Translation');
  await user.selectOptions(screen.getByLabelText('com_ai_agents'), 'agent_example');
  await user.type(screen.getByLabelText('com_ai_service_slug'), 'translate');
  await user.click(screen.getByRole('button', { name: 'com_ai_service_save_draft' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('com_ai_service_error');
  expect(screen.getByLabelText('com_ai_service_slug')).toHaveValue('translate');
  expect(screen.queryByText('private diagnostic')).not.toBeInTheDocument();
  expect(dataService.publishApiService).not.toHaveBeenCalled();
});

it('waits for role permissions without incorrectly showing a permission denial', () => {
  mockRole.isLoading = true;
  setup();
  expect(screen.getByRole('status')).toHaveTextContent('com_ui_loading');
  expect(screen.queryByText('com_ai_permission_required')).not.toBeInTheDocument();
  expect(dataService.getApiServices).not.toHaveBeenCalled();
});
it('shows a permission denial only after permissions have loaded', () => {
  mockRole.data.permissions.AGENTS.CREATE = false;
  setup();
  expect(screen.getByRole('status')).toHaveTextContent('com_ai_permission_required');
  expect(screen.queryByText('com_ui_loading')).not.toBeInTheDocument();
  expect(dataService.getApiServices).not.toHaveBeenCalled();
});
it('explains a disabled backend feature and recovers through Retry', async () => {
  jest.mocked(dataService.getApiServices).mockRejectedValue(
    Object.assign(new Error('private diagnostic'), {
      isAxiosError: true,
      response: { status: 403, data: { code: 'API_SERVICE_DISABLED' } },
    }),
  );
  setup();
  expect(await screen.findByRole('alert')).toHaveTextContent('com_ai_service_disabled');
  expect(screen.queryByText('com_ai_service_forbidden')).not.toBeInTheDocument();
  expect(screen.queryByText('com_ui_loading')).not.toBeInTheDocument();
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
  jest.mocked(dataService.getApiServices).mockResolvedValue([]);
  await userEvent.click(screen.getByRole('button', { name: 'com_ui_retry' }));
  expect(await screen.findByRole('form')).toBeInTheDocument();
});
