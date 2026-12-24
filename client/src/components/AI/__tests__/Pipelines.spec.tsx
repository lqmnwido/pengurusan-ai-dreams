import { AxiosError } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { dataService } from 'librechat-data-provider';
import { FormProvider, useForm } from 'react-hook-form';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Pipeline } from 'librechat-data-provider';
import type { AgentForm } from '~/common';
import PipelineSelection from '../../SidePanel/Agents/Pipeline';
import Pipelines from '../Pipelines';

let mockUserId = 'owner';
const mockLocalize = (key: string, values?: Record<string, string | number>) =>
  values?.name ? `${key} ${values.name}` : key;
jest.mock('~/hooks', () => ({
  useLocalize: () => mockLocalize,
  useAuthContext: () => ({ user: { id: mockUserId } }),
  useHasAccess: () => false,
}));
jest.mock('~/data-provider', () => ({
  useAvailableToolsQuery: () => ({
    data: [{ pluginKey: 'search', name: 'Search' }],
    isLoading: false,
    isError: false,
  }),
  useMCPToolsQuery: () => ({ data: { servers: {} }, isLoading: false, isError: false }),
  useListAgentsQuery: () => ({
    data: { data: [{ id: 'agent-one', name: 'Summarizer' }] },
    isLoading: false,
    isError: false,
  }),
}));
jest.mock('librechat-data-provider', () => ({
  ...jest.requireActual('librechat-data-provider'),
  dataService: { listPipelines: jest.fn(), savePipeline: jest.fn(), deletePipeline: jest.fn() },
}));
jest.mock('~/data-provider/Endpoints/models', () => ({
  useModelCatalog: () => ({ data: { Test: ['model'] }, isLoading: false, isError: false }),
}));

const record: Pipeline = {
  id: '8ff2f03d-9eb7-4d1e-9ab0-f455d624d00b',
  revision: 1,
  name: 'V2T',
  description: 'Media processing',
  createdAt: '2026-12-24T00:00:00.000Z',
  updatedAt: '2026-12-24T00:00:00.000Z',
  steps: [
    {
      id: '14e1ad2a-6af4-4f5d-8a52-161ece42d91f',
      name: 'FFmpeg',
      kind: 'normalize',
      sampleRate: 16000,
      channels: 1,
    },
  ],
};
function setup(path = '/') {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
          logger: { log: console.log, warn: console.warn, error: jest.fn() },
        })
      }
    >
      <MemoryRouter initialEntries={[path]}>
        <Pipelines />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  jest.clearAllMocks();
  mockUserId = 'owner';
  jest
    .mocked(dataService.listPipelines)
    .mockResolvedValue({ items: [], total: 0, offset: 0, limit: 20, maxSteps: 20 });
  jest.mocked(dataService.savePipeline).mockResolvedValue(record);
});
it('adds steps directly and keeps descriptions, models and tools with their steps when reordered', async () => {
  setup();
  fireEvent.click(await screen.findByRole('button', { name: 'com_pipeline_create' }));
  expect(screen.getByText('com_pipeline_no_steps')).toBeVisible();
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('com_ui_name'), { target: { value: 'Report' } });
  for (const [i, name] of ['Research', 'Write'].entries()) {
    fireEvent.click(screen.getByRole('button', { name: 'com_pipeline_add_step' }));
    fireEvent.change(screen.getAllByLabelText('com_pipeline_step_name')[i], {
      target: { value: name },
    });
    fireEvent.change(screen.getAllByLabelText('com_pipeline_step_description')[i], {
      target: { value: name + ' summary' },
    });
    fireEvent.click(screen.getAllByRole('combobox', { name: /com_pipeline_default_model/ })[i]);
    fireEvent.click(await screen.findByRole('option', { name: 'Test / model' }));
  }
  fireEvent.click(screen.getAllByRole('checkbox', { name: 'Search' })[0]);
  fireEvent.click(screen.getByRole('button', { name: 'com_pipeline_move_up Write' }));
  expect(screen.getAllByLabelText('com_pipeline_step_description')[0]).toHaveValue('Write summary');
  fireEvent.click(screen.getByRole('button', { name: 'com_ui_save' }));
  await waitFor(() =>
    expect(dataService.savePipeline).toHaveBeenCalledWith(
      {
        name: 'Report',
        description: '',
        steps: ['Write', 'Research'].map((name) =>
          expect.objectContaining({
            kind: 'model',
            name,
            description: name + ' summary',
            instructions: '',
            configuration: {
              model: { provider: 'Test', model: 'model' },
              tools: name === 'Write' ? [] : ['search'],
            },
          }),
        ),
      },
      undefined,
    ),
  );
  expect(await screen.findByRole('status')).toHaveTextContent('com_pipeline_saved');
});
it('edits legacy media steps without descriptions and validates overlap', async () => {
  const existing: Pipeline = {
    ...record,
    steps: [
      ...record.steps,
      {
        kind: 'chunk',
        id: '8ff2f03d-9eb7-4d1e-9ab0-f455d624d00b',
        name: 'Chunk',
        seconds: 300,
        overlap: 0,
      },
    ],
  };
  jest
    .mocked(dataService.listPipelines)
    .mockResolvedValue({ items: [existing], total: 1, offset: 0, limit: 20, maxSteps: 20 });
  setup();
  fireEvent.click(await screen.findByRole('button', { name: 'com_pipeline_open V2T' }));
  expect(screen.getAllByLabelText('com_pipeline_step_description')[0]).toHaveValue('');
  fireEvent.change(screen.getByLabelText('com_pipeline_overlap'), { target: { value: '300' } });
  expect(screen.getByRole('button', { name: 'com_ui_save' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'com_pipeline_remove_step Chunk' }));
  expect(screen.getByRole('button', { name: 'com_ui_save' })).toBeEnabled();
});
it('preserves agent steps opened from Agents', async () => {
  setup('/ai/configuration/pipelines?agent=agent-one');
  fireEvent.change(await screen.findByLabelText('com_ui_name'), { target: { value: 'Summary' } });
  fireEvent.change(screen.getByLabelText('com_pipeline_instructions'), {
    target: { value: 'Summarize.' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'com_ui_save' }));
  await waitFor(() =>
    expect(dataService.savePipeline).toHaveBeenCalledWith(
      expect.objectContaining({
        steps: [
          expect.objectContaining({
            kind: 'agent',
            agentId: 'agent-one',
            instructions: 'Summarize.',
          }),
        ],
      }),
      undefined,
    ),
  );
});
it('keeps edited input on a revision conflict and confirms discarding changes', async () => {
  jest
    .mocked(dataService.listPipelines)
    .mockResolvedValue({ items: [record], total: 1, offset: 0, limit: 20, maxSteps: 20 });
  const error = new AxiosError('conflict');
  Object.assign(error, { response: { status: 409 } });
  jest.mocked(dataService.savePipeline).mockRejectedValue(error);
  setup();
  fireEvent.click(await screen.findByRole('button', { name: 'com_pipeline_open V2T' }));
  fireEvent.change(screen.getByLabelText('com_ui_name'), { target: { value: 'Updated' } });
  fireEvent.click(screen.getByRole('button', { name: 'com_ui_save' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('com_pipeline_conflict');
  expect(screen.getByLabelText('com_ui_name')).toHaveValue('Updated');
  fireEvent.click(screen.getByRole('button', { name: 'com_ui_cancel' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('com_pipeline_discard');
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'com_ui_cancel' }),
  );
  expect(screen.getByLabelText('com_ui_name')).toHaveValue('Updated');
});
it('shows load errors with retry and confirms deletion before sending a revision', async () => {
  jest.mocked(dataService.listPipelines).mockRejectedValueOnce(new Error('offline'));
  setup();
  expect(await screen.findByRole('alert')).toHaveTextContent('com_pipeline_load_error');
  jest
    .mocked(dataService.listPipelines)
    .mockResolvedValue({ items: [record], total: 1, offset: 0, limit: 20, maxSteps: 20 });
  fireEvent.click(screen.getByRole('button', { name: 'com_ui_retry' }));
  fireEvent.click(await screen.findByRole('button', { name: 'com_pipeline_delete_named V2T' }));
  expect(dataService.deletePipeline).not.toHaveBeenCalled();
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'com_ui_confirm' }),
  );
  await waitFor(() => expect(dataService.deletePipeline).toHaveBeenCalledWith(record.id, 1));
});

it("does not show a previous account's cached pipelines while the next account loads", async () => {
  jest
    .mocked(dataService.listPipelines)
    .mockResolvedValue({ items: [record], total: 1, offset: 0, limit: 20, maxSteps: 20 });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tree = () => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Pipelines />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(tree());
  expect(await screen.findByRole('button', { name: 'com_pipeline_open V2T' })).toBeInTheDocument();
  jest.mocked(dataService.listPipelines).mockReturnValueOnce(new Promise<never>(() => {}));
  mockUserId = 'another-owner';
  view.rerender(tree());
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'com_pipeline_open V2T' })).not.toBeInTheDocument(),
  );
  expect(screen.getByRole('status')).toHaveTextContent('com_ui_loading');
  view.unmount();
  client.clear();
});

it('switches between a pipeline and direct settings without mixing tools or models', async () => {
  const configured = {
    ...record,
    steps: record.steps.map((step) => ({
      ...step,
      configuration: { model: { provider: 'Test', model: 'research' }, tools: ['search'] },
    })),
  };
  jest
    .mocked(dataService.listPipelines)
    .mockResolvedValue({ items: [configured], total: 1, offset: 0, limit: 20, maxSteps: 20 });
  const submit = jest.fn();
  function Form() {
    const methods = useForm<AgentForm>({ defaultValues: { model: 'direct', tools: ['custom'] } });
    return (
      <FormProvider {...methods}>
        <form onSubmit={methods.handleSubmit(submit)}>
          <PipelineSelection ready />
          <button type="submit">{'Save'}</button>
        </form>
      </FormProvider>
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <Form />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(screen.getByRole('radio', { name: 'com_pipeline_direct' })).toBeChecked();
  expect(dataService.listPipelines).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('radio', { name: 'com_pipeline_title' }));
  const menu = await screen.findByRole('combobox');
  await waitFor(() => expect(menu).toBeEnabled());
  fireEvent.click(menu);
  fireEvent.click(await screen.findByRole('option', { name: 'V2T' }));
  expect(await screen.findByText(/Test \/ research/)).toBeVisible();
  fireEvent.click(screen.getByRole('radio', { name: 'com_pipeline_direct' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(submit).toHaveBeenCalledWith(
      expect.objectContaining({ pipelineId: '', model: 'direct', tools: ['custom'] }),
      expect.anything(),
    ),
  );
});
