import copy from 'copy-to-clipboard';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { dataService } from 'librechat-data-provider';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import type { ApiService } from 'librechat-data-provider';
import Services from '../Services';

jest.mock('copy-to-clipboard', () => jest.fn(() => true));

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string) => key,
  useAuthContext: () => ({ user: { id: 'owner', role: 'ADMIN' } }),
  useHasAccess: () => true,
}));
let mockRole = {
  isLoading: false,
  isError: false,
  error: null as unknown,
  data: { permissions: { AGENTS: { USE: true, CREATE: true } } },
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
    deleteApiService: jest.fn(),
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
      <MemoryRouter>
        <Services />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  jest.clearAllMocks();
  mockRole = {
    isLoading: false,
    isError: false,
    error: null,
    data: { permissions: { AGENTS: { USE: true, CREATE: true } } },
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
  await user.click(screen.getByRole('switch', { name: 'com_ai_service_crud' }));
  await user.click(screen.getByRole('switch', { name: 'com_ai_service_contract' }));
  await user.type(within(form).getByLabelText('com_ai_service_name'), 'Translation');
  await user.click(within(form).getByRole('combobox', { name: /^com_ai_agents/ }));
  await user.click(await screen.findByRole('option', { name: 'Example assistant' }));
  await user.click(within(form).getByRole('combobox', { name: /com_ai_service_method/ }));
  await user.click(await screen.findByRole('option', { name: 'GET' }));
  await user.type(within(form).getByLabelText('com_ai_service_slug'), 'translate');
  await user.click(within(form).getByRole('button', { name: 'com_ai_service_save_draft' }));
  await waitFor(() =>
    expect(dataService.saveApiService).toHaveBeenCalledWith(service.id, {
      revision: 0,
      draft: { ...service.draft, method: 'GET', crud: false, contract: undefined },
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
  await screen.findByLabelText('com_ai_service_name');
  await user.click(screen.getByRole('switch', { name: 'com_ai_service_crud' }));
  await user.click(screen.getByRole('switch', { name: 'com_ai_service_contract' }));
  await user.type(screen.getByLabelText('com_ai_service_name'), 'Translation');
  await user.click(screen.getByRole('combobox', { name: /^com_ai_agents/ }));
  await user.click(await screen.findByRole('option', { name: 'Example assistant' }));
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

it('keeps the live endpoint and request example distinct from pending edits', async () => {
  const published = {
    ...service.draft,
    method: 'GET' as const,
    slug: 'live-route',
    name: 'Live service',
  };
  jest.mocked(dataService.getApiServices).mockResolvedValue([{ ...service, published }]);
  setup();
  const user = userEvent.setup();
  expect(await screen.findByText('Live service')).toBeVisible();
  expect(screen.getByText('com_ai_service_pending')).toBeVisible();
  await user.click(screen.getByText('com_ai_service_example'));
  const command = screen.getByText(/curl --get/);
  expect(command).toHaveTextContent('/api/v1/agents/live-route/');
  expect(command).toHaveTextContent('Bearer $AGENT_API_KEY');
  expect(command).not.toHaveTextContent('translate');
  expect(screen.queryByRole('button', { name: 'com_ui_delete' })).not.toBeInTheDocument();
  const search = screen.getByRole('searchbox');
  await user.type(search, 'nonexistent');
  expect(screen.getByText('com_workspace_no_options')).toBeVisible();
  await user.clear(search);
  await user.click(screen.getByRole('button', { name: 'com_ai_service_edit' }));
  expect(screen.getByLabelText('com_ai_service_slug')).toHaveValue('translate');
  expect(screen.queryByRole('button', { name: 'com_ai_service_publish' })).not.toBeInTheDocument();
});
it('confirms deletion of an unpublished draft and refreshes the list', async () => {
  jest.mocked(dataService.getApiServices).mockResolvedValue([service]);
  jest.mocked(dataService.deleteApiService).mockImplementation(async () => {
    jest.mocked(dataService.getApiServices).mockResolvedValue([]);
  });
  setup();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'com_ui_delete' }));
  expect(dataService.deleteApiService).not.toHaveBeenCalled();
  await user.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'com_ui_confirm' }),
  );
  expect(await screen.findByText('com_ai_service_deleted')).toBeVisible();
  expect(dataService.deleteApiService).toHaveBeenCalledWith(service.id, service.revision);
  expect(await screen.findByText('com_ai_service_empty')).toBeVisible();
});

it('requires agent use permission as well as create permission', () => {
  mockRole.data.permissions.AGENTS.USE = false;
  setup();
  expect(screen.getByRole('status')).toHaveTextContent('com_ai_permission_required');
  expect(dataService.getApiServices).not.toHaveBeenCalled();
});

it('filters published services independently from saved drafts', async () => {
  jest.mocked(dataService.getApiServices).mockResolvedValue([
    service,
    {
      ...service,
      id: '042c9008-4f11-494c-8044-d8c536378b40',
      draft: { ...service.draft, name: 'Live translation', slug: 'live' },
      published: { ...service.draft, name: 'Live translation', slug: 'live' },
    },
  ]);
  setup();
  const user = userEvent.setup();
  await screen.findByText('Translation');
  await user.click(screen.getByRole('combobox', { name: /com_ai_service_filter/ }));
  await user.click(await screen.findByRole('option', { name: 'com_ai_service_filter_published' }));
  expect(screen.getByText('Live translation')).toBeVisible();
  expect(screen.queryByText('Translation')).not.toBeInTheDocument();
});

it('edits the JSON contract, blocks invalid JSON and saves the input and output fields', async () => {
  jest.mocked(dataService.saveApiService).mockResolvedValue(service);
  setup();
  const user = userEvent.setup();
  await screen.findByLabelText('com_ai_service_name');
  await user.click(screen.getByRole('switch', { name: 'com_ai_service_crud' }));
  await user.click(screen.getByRole('switch', { name: 'com_ai_service_contract' }));
  await user.type(screen.getByLabelText('com_ai_service_name'), 'Translation');
  await user.click(screen.getByRole('combobox', { name: /^com_ai_agents/ }));
  await user.click(await screen.findByRole('option', { name: 'Example assistant' }));
  await user.type(screen.getByLabelText('com_ai_service_slug'), 'translate');
  expect(screen.getByText('com_ai_service_post_help')).toBeVisible();
  await user.click(screen.getByRole('switch', { name: 'com_ai_service_contract' }));
  expect(screen.getByText('com_ai_service_json_post_help')).toBeVisible();
  expect(screen.queryByText('com_ai_service_post_help')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('com_ai_service_input_json'), {
    target: { value: '{broken' },
  });
  expect(screen.getByRole('button', { name: 'com_ai_service_save_draft' })).toBeDisabled();
  const contract = { input: { nama: '', apa: '' }, output: [{ jawapan: '', siapa: '' }] };
  fireEvent.change(screen.getByLabelText('com_ai_service_input_json'), {
    target: { value: JSON.stringify(contract.input) },
  });
  fireEvent.change(screen.getByLabelText('com_ai_service_output_json'), {
    target: { value: JSON.stringify(contract.output) },
  });
  await user.click(screen.getByRole('button', { name: 'com_ai_service_save_draft' }));
  await waitFor(() =>
    expect(dataService.saveApiService).toHaveBeenCalledWith(service.id, {
      revision: 0,
      draft: { ...service.draft, crud: false, contract },
    }),
  );
});

it('switches request help with the contract and HTTP method', async () => {
  setup();
  const user = userEvent.setup();
  await user.click(await screen.findByRole('switch', { name: 'com_ai_service_crud' }));
  await user.click(screen.getByRole('combobox', { name: /com_ai_service_method/ }));
  await user.click(await screen.findByRole('option', { name: 'GET' }));
  expect(screen.getByText('com_ai_service_json_get_help')).toBeVisible();
  expect(screen.queryByText('com_ai_service_get_help')).not.toBeInTheDocument();
  await user.click(screen.getByRole('switch', { name: 'com_ai_service_contract' }));
  expect(screen.getByText('com_ai_service_get_help')).toBeVisible();
  expect(screen.queryByText('com_ai_service_json_get_help')).not.toBeInTheDocument();
});

it('documents a published JSON contract without treating identical objects as pending edits', async () => {
  const draft = { ...service.draft, contract: { input: { nama: '' }, output: [{ jawapan: '' }] } };
  jest
    .mocked(dataService.getApiServices)
    .mockResolvedValue([{ ...service, draft, published: JSON.parse(JSON.stringify(draft)) }]);
  setup();
  const user = userEvent.setup();
  await user.click(await screen.findByText('com_ai_service_example'));
  expect(screen.getByText('com_ai_service_input_json')).toBeVisible();
  expect(screen.getByText('com_ai_service_output_json')).toBeVisible();
  expect(screen.queryByText('com_ai_service_pending')).not.toBeInTheDocument();
  expect(screen.getByText(/curl .*--data/)).toHaveTextContent('"nama":""');
});

it('defaults new services to all CRUD operations and saves one configuration', async () => {
  jest.mocked(dataService.saveApiService).mockResolvedValue(service);
  setup();
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('com_ai_service_name'), 'People');
  expect(screen.getByRole('switch', { name: 'com_ai_service_crud' })).toBeChecked();
  expect(screen.queryByRole('combobox', { name: /com_ai_service_method/ })).not.toBeInTheDocument();
  expect(screen.getByRole('switch', { name: 'com_ai_service_contract' })).toBeDisabled();
  await user.click(screen.getByRole('combobox', { name: /^com_ai_agents/ }));
  await user.click(await screen.findByRole('option', { name: 'Example assistant' }));
  await user.type(screen.getByLabelText('com_ai_service_slug'), 'people');
  await user.click(screen.getByRole('button', { name: 'com_ai_service_save_draft' }));
  await waitFor(() =>
    expect(dataService.saveApiService).toHaveBeenCalledWith(service.id, {
      revision: 0,
      draft: expect.objectContaining({
        crud: true,
        method: 'POST',
        slug: 'people',
        contract: expect.objectContaining({ input: { nama: '', apa: '', siapa: '' } }),
      }),
    }),
  );
});

it('shows short service paths and documents each automatically created CRUD operation', async () => {
  const draft = {
    ...service.draft,
    crud: true,
    contract: { input: { nama: '' }, output: [{ jawapan: '' }] },
  };
  jest
    .mocked(dataService.getApiServices)
    .mockResolvedValue([{ ...service, draft, published: draft }]);
  setup();
  const user = userEvent.setup();
  expect(await screen.findByText('/agents/translate/')).toBeVisible();
  await user.click(screen.getAllByRole('button', { name: 'com_ui_copy' })[0]);
  expect(copy).toHaveBeenCalledWith(
    new URL('/api/v1/agents/translate/', window.location.origin).href,
  );
  await user.click(screen.getByText('com_ai_service_example'));
  for (const key of ['create', 'list', 'read', 'update', 'delete']) {
    expect(screen.getByText(new RegExp('com_ai_service_' + key + '_result'))).toBeVisible();
  }
  expect(screen.getByText('com_ai_service_result_response')).toBeVisible();
});
