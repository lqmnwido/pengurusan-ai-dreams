import { MemoryRouter } from 'react-router-dom';
import { dataService } from 'librechat-data-provider';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import AgentTest from '../AgentTest';

const choices = [
  { id: 'agent_one', name: 'One' },
  { id: 'agent_two', name: 'Two' },
];
const mockList = { data: { data: choices }, isError: false, isLoading: false, refetch: jest.fn() };
jest.mock('~/hooks', () => ({ useLocalize: () => (key: string) => key }));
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
  const select = screen.getByRole('combobox');
  fireEvent.change(select, { target: { value: 'agent_one' } });
  expect(screen.getByText('demo')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'question' } });
  fireEvent.click(screen.getByRole('button', { name: 'com_ai_test_model' }));
  expect(await screen.findByText('answer')).toBeInTheDocument();
  expect(dataService.testAgent).toHaveBeenCalledWith(
    'agent_one',
    'question',
    expect.any(AbortSignal),
  );
  fireEvent.change(select, { target: { value: 'agent_two' } });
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
