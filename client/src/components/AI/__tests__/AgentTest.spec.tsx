import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { dataService } from 'librechat-data-provider';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AgentTest from '../AgentTest';

const choices = [
  { id: 'agent_one', name: 'One' },
  { id: 'agent_two', name: 'Two' },
];
const mockList = { data: { data: choices }, isError: false, isLoading: false, refetch: jest.fn() };
jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string) => key,
  useAuthContext: () => ({ user: { id: 'owner' } }),
}));
jest.mock('~/data-provider', () => ({
  useListAgentsQuery: () => mockList,
  useGetAgentByIdQuery: (id: string) => ({
    data: { id, name: id, provider: 'Ollama', model: 'demo' },
  }),
}));
jest.mock('librechat-data-provider', () => ({
  ...jest.requireActual('librechat-data-provider'),
  dataService: { testAgent: jest.fn() },
}));
function setup() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <AgentTest />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

it('loads available agents, posts only the prompt and selected ID, and clears the panel on switch', async () => {
  jest
    .mocked(dataService.testAgent)
    .mockResolvedValue({ output: 'answer', tokens: 7, elapsedMs: 100 });
  setup();
  const user = userEvent.setup();
  const select = screen.getByRole('combobox');
  await user.click(select);
  await user.click(await screen.findByRole('option', { name: 'One' }));
  expect(screen.getByText('demo')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'question' } });
  fireEvent.click(screen.getByRole('button', { name: 'com_ai_test_model' }));
  expect(await screen.findByText('answer')).toBeInTheDocument();
  expect(dataService.testAgent).toHaveBeenCalledWith(
    'agent_one',
    'question',
    expect.any(AbortSignal),
  );
  await waitFor(() =>
    expect(screen.getByRole('combobox')).toHaveAttribute('aria-expanded', 'false'),
  );
  await user.click(screen.getByRole('combobox'));
  const search = await screen.findByRole('combobox', { name: 'com_workspace_search_agents' });
  await user.clear(search);
  await user.type(search, 'Two');
  await user.click(await screen.findByRole('option', { name: 'Two' }));
  expect(screen.queryByText('answer')).not.toBeInTheDocument();
  expect(screen.getByRole('textbox')).toHaveValue('');
});
it('shows loading and permits retry after a list error', () => {
  mockList.isLoading = true;
  const view = setup();
  expect(screen.getByRole('status')).toHaveTextContent('com_ui_loading');
  view.unmount();
  mockList.isLoading = false;
  mockList.isError = true;
  setup();
  expect(screen.getByRole('alert')).toHaveTextContent('com_agent_test_error');
  fireEvent.click(screen.getByRole('button', { name: 'com_ui_retry' }));
  expect(mockList.refetch).toHaveBeenCalled();
  mockList.isError = false;
});
