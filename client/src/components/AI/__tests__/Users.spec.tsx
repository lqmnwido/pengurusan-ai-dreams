import userEvent from '@testing-library/user-event';
import { dataService } from 'librechat-data-provider';
import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Users from '../Users';

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string, variables?: Record<string, string>) =>
    variables ? `${key} ${variables[0]}` : key,
  useAuthContext: () => ({ user: { id: 'admin-id', role: 'ADMIN' } }),
}));
jest.mock('librechat-data-provider', () => ({
  ...jest.requireActual('librechat-data-provider'),
  dataService: {
    getAdminAiUsers: jest.fn(),
    getAdminAiRoles: jest.fn(),
    assignAdminAiRole: jest.fn(),
  },
}));
function setup() {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
          logger: { log: jest.fn(), warn: jest.fn(), error: jest.fn() },
        })
      }
    >
      <Users />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(dataService.getAdminAiUsers).mockResolvedValue({
    users: [
      { id: 'admin-id', name: 'Admin', email: 'admin@example.com', role: 'ADMIN' },
      { id: 'user-id', name: 'Employee', email: 'user@example.com', role: 'USER' },
    ],
    total: 2,
    limit: 20,
    offset: 0,
  });
  jest.mocked(dataService.getAdminAiRoles).mockResolvedValue({
    roles: [{ name: 'ADMIN' }, { name: 'USER' }, { name: 'EDITOR' }],
    total: 3,
    limit: 100,
    offset: 0,
  });
});
it('assigns a role through the backend and protects the current administrator', async () => {
  jest.mocked(dataService.assignAdminAiRole).mockResolvedValue();
  setup();
  const selector = await screen.findByRole('combobox', {
    name: 'com_ai_admin_assign_role user@example.com',
  });
  expect(
    screen.getByRole('combobox', { name: 'com_ai_admin_assign_role admin@example.com' }),
  ).toBeDisabled();
  await userEvent.selectOptions(selector, 'EDITOR');
  await waitFor(() =>
    expect(dataService.assignAdminAiRole).toHaveBeenCalledWith({
      userId: 'user-id',
      role: 'EDITOR',
      previousRole: 'USER',
    }),
  );
  expect(await screen.findByRole('status')).toHaveTextContent('com_ai_admin_saved');
});
it('shows an actionable failure without forwarding server diagnostics', async () => {
  jest
    .mocked(dataService.assignAdminAiRole)
    .mockRejectedValue(new Error('private server diagnostic'));
  setup();
  await userEvent.selectOptions(
    await screen.findByRole('combobox', { name: 'com_ai_admin_assign_role user@example.com' }),
    'EDITOR',
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('com_ai_admin_assign_error');
  expect(screen.queryByText('private server diagnostic')).not.toBeInTheDocument();
});
