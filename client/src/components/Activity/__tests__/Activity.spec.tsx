import { MemoryRouter } from 'react-router-dom';
import { dataService } from 'librechat-data-provider';
import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Dashboard from '../Dashboard';
import Activity from '../Activity';

jest.mock('~/hooks', () => ({
  useAuthContext: () => ({ user: { id: 'admin', role: 'ADMIN' } }),
  useLocalize: () => (key: string) => key,
}));

jest.mock('~/data-provider', () => ({
  useGetStartupConfig: () => ({ data: { userActivityEnabled: true } }),
}));

jest.mock('librechat-data-provider', () => ({
  ...jest.requireActual('librechat-data-provider'),
  dataService: {
    getActivityUsers: jest.fn(),
    getActivityDashboard: jest.fn(),
    getActivityOverview: jest.fn(),
    getActivityMessages: jest.fn(),
  },
}));

it('shows loading, allows retry, and opens a conversation with its prompt and response', async () => {
  jest
    .mocked(dataService.getActivityUsers)
    .mockRejectedValueOnce(new Error('Unavailable'))
    .mockResolvedValueOnce({
      hasMore: false,
      items: [{ id: 'owner', name: 'Owner', email: 'owner@example.test' }],
    });
  jest.mocked(dataService.getActivityOverview).mockResolvedValue({
    usage: { promptTokens: 12, completionTokens: 8 },
    conversations: {
      hasMore: false,
      items: [{ id: 'chat', title: 'Retained chat', updatedAt: '' }],
    },
  });
  jest.mocked(dataService.getActivityMessages).mockResolvedValue({
    hasMore: false,
    items: [
      { id: 'prompt', prompt: true, text: 'Example question' },
      { id: 'response', prompt: false, text: 'Example answer' },
    ],
  });
  const client = new QueryClient({
    logger: { log: console.log, warn: console.warn, error: jest.fn() },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Activity />
      </MemoryRouter>
    </QueryClientProvider>,
  );

  expect(screen.getByRole('status')).toHaveTextContent('com_activity_loading');
  expect(await screen.findByRole('alert')).toHaveTextContent('com_activity_error');
  fireEvent.click(screen.getByRole('button', { name: 'com_activity_retry' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Owner (owner@example.test)' }));
  expect(await screen.findByText('12')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retained chat' }));
  expect(await screen.findByText('Example question')).toBeInTheDocument();
  expect(screen.getByText('Example answer')).toBeInTheDocument();
  expect(screen.getByText('60%')).toBeInTheDocument();
  expect(screen.getByText('40%')).toBeInTheDocument();
  expect(screen.getByText('20')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Owner (owner@example.test)' })).toHaveAttribute(
    'aria-current',
    'true',
  );
  fireEvent.click(screen.getByRole('button', { name: 'com_activity_back_history' }));
  expect(screen.queryByText('Example question')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Retained chat' })).toBeInTheDocument();
});

it('loads the dashboard, changes dates and opens the all-time user view', async () => {
  const account = { id: 'owner', name: 'Owner', email: 'owner@example.test' };
  jest.mocked(dataService.getActivityDashboard).mockResolvedValue({
    users: 1,
    active: 1,
    conversations: 1,
    tokens: 20,
    hasMore: false,
    days: [
      { date: '2026-01-01', active: 1, conversations: 1, promptTokens: 12, completionTokens: 8 },
    ],
    models: [{ model: 'demo', tokens: 20 }],
    items: [{ ...account, tokens: 20, conversations: 1, lastActivity: null }],
  });
  jest.mocked(dataService.getActivityUsers).mockResolvedValue({ items: [account], hasMore: false });
  jest.mocked(dataService.getActivityOverview).mockResolvedValue({
    usage: { promptTokens: 12, completionTokens: 8 },
    conversations: { items: [], hasMore: false },
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/?from=2026-01-01&to=2026-01-01']}>
        <Dashboard />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(screen.getByRole('status')).toHaveTextContent('com_activity_loading');
  expect(await screen.findByText('demo')).toBeInTheDocument();
  expect(screen.getAllByRole('img')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'com_ops_month' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Owner' }));
  expect(await screen.findByText('com_activity_empty_history')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'com_ops_back' }));
  expect(await screen.findByText('demo')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'com_ops_month' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

it('recovers from a dashboard failure and shows an empty period', async () => {
  jest
    .mocked(dataService.getActivityDashboard)
    .mockRejectedValueOnce(new Error('private diagnostic'))
    .mockResolvedValueOnce({
      users: 0,
      active: 0,
      tokens: 0,
      conversations: 0,
      items: [],
      models: [],
      days: [],
      hasMore: false,
    });
  const client = new QueryClient({
    logger: { log: console.log, warn: console.warn, error: jest.fn() },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('com_activity_error');
  expect(screen.queryByText('private diagnostic')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'com_activity_retry' }));
  expect(await screen.findByText('com_ops_empty')).toBeInTheDocument();
  expect(screen.getByText('com_activity_empty_users')).toBeInTheDocument();
});
