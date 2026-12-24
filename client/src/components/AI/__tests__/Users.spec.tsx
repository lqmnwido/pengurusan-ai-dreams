import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import { dataService } from 'librechat-data-provider';
import { render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Users from '../Users';

jest.mock('~/hooks', () => ({
  useLocalize: () => (key: string, variables?: Record<string, string | number>) =>
    variables ? `${key} ${Object.values(variables)[0]}` : key,
  useAuthContext: () => ({ user: { id: 'admin-id', role: 'ADMIN', isSuperAdmin: true } }),
}));
jest.mock('librechat-data-provider', () => ({
  ...jest.requireActual('librechat-data-provider'),
  dataService: {
    getAdminAiUsers: jest.fn(),
    getAdminAiRoles: jest.fn(),
    assignAdminAiRole: jest.fn(),
    getAdminAiGroups: jest.fn(),
    createAdminAiRole: jest.fn(),
    updateAdminAiRole: jest.fn(),
    deleteAdminAiRole: jest.fn(),
    createAdminAiGroup: jest.fn(),
    updateAdminAiGroup: jest.fn(),
    deleteAdminAiGroup: jest.fn(),
    getAdminAiGroupMembers: jest.fn(),
    addAdminAiGroupMember: jest.fn(),
    removeAdminAiGroupMember: jest.fn(),
  },
}));
const group = {
  _id: '507f1f77bcf86cd799439011',
  name: 'Editors',
  description: 'Editorial team',
  source: 'local' as const,
  memberIds: [],
};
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
      <MemoryRouter>
        <Users />
      </MemoryRouter>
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
  jest
    .mocked(dataService.getAdminAiGroups)
    .mockResolvedValue({ groups: [group], total: 1, limit: 20, offset: 0 });
  jest
    .mocked(dataService.getAdminAiGroupMembers)
    .mockResolvedValue({ members: [], total: 0, limit: 20, offset: 0 });
});
async function chooseRole() {
  const selector = await screen.findByRole('combobox', {
    name: 'com_ai_admin_assign_role user@example.com',
  });
  await userEvent.click(selector);
  await userEvent.click(await screen.findByRole('option', { name: 'EDITOR' }));
}
it('requires an explicit save after choosing a role and protects the current administrator', async () => {
  jest.mocked(dataService.assignAdminAiRole).mockResolvedValue();
  setup();
  await chooseRole();
  expect(
    screen.getByRole('combobox', { name: 'com_ai_admin_assign_role admin@example.com' }),
  ).toBeDisabled();
  expect(dataService.assignAdminAiRole).not.toHaveBeenCalled();
  await userEvent.click(
    screen.getByRole('button', { name: 'com_access_save_role_named Employee' }),
  );
  await waitFor(() =>
    expect(dataService.assignAdminAiRole).toHaveBeenCalledWith({
      userId: 'user-id',
      role: 'EDITOR',
      previousRole: 'USER',
    }),
  );
  expect(await screen.findByRole('status')).toHaveTextContent('com_ai_admin_saved');
});
it('allows cancelling a dropdown selection without changing the account', async () => {
  setup();
  await chooseRole();
  await userEvent.click(screen.getByRole('button', { name: 'com_ui_cancel' }));
  expect(dataService.assignAdminAiRole).not.toHaveBeenCalled();
  expect(
    screen.queryByRole('button', { name: 'com_access_save_role_named Employee' }),
  ).not.toBeInTheDocument();
});
it('keeps failed assignment diagnostics private and permits retry', async () => {
  jest
    .mocked(dataService.assignAdminAiRole)
    .mockRejectedValue(new Error('private server diagnostic'));
  setup();
  await chooseRole();
  await userEvent.click(
    screen.getByRole('button', { name: 'com_access_save_role_named Employee' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('com_access_save_error');
  expect(screen.queryByText('private server diagnostic')).not.toBeInTheDocument();
});
it('creates a role from the role tab using a labelled dialog', async () => {
  jest.mocked(dataService.createAdminAiRole).mockResolvedValue();
  setup();
  await userEvent.click(screen.getByRole('tab', { name: 'com_access_roles' }));
  await userEvent.click(screen.getByRole('button', { name: 'com_access_add_role' }));
  const dialog = screen.getByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText('com_ui_name'), 'REVIEWER');
  await userEvent.type(within(dialog).getByLabelText('com_ui_description'), 'Reviews content');
  await userEvent.click(within(dialog).getByRole('button', { name: 'com_ui_save' }));
  await waitFor(() =>
    expect(dataService.createAdminAiRole).toHaveBeenCalledWith({
      name: 'REVIEWER',
      description: 'Reviews content',
    }),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});
it('creates a group and provides member management', async () => {
  jest.mocked(dataService.createAdminAiGroup).mockResolvedValue();
  jest.mocked(dataService.addAdminAiGroupMember).mockResolvedValue();
  setup();
  await userEvent.click(screen.getByRole('tab', { name: 'com_access_groups' }));
  await userEvent.click(screen.getByRole('button', { name: 'com_access_add_group' }));
  let dialog = screen.getByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText('com_ui_name'), 'Support');
  await userEvent.click(within(dialog).getByRole('button', { name: 'com_ui_save' }));
  await waitFor(() =>
    expect(dataService.createAdminAiGroup).toHaveBeenCalledWith({
      name: 'Support',
      description: '',
    }),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await userEvent.click(
    await screen.findByRole('button', { name: 'com_access_manage_named_group Editors' }),
  );
  dialog = screen.getByRole('dialog');
  await userEvent.click(
    await within(dialog).findByRole('button', { name: 'com_access_add_member_named Employee' }),
  );
  await waitFor(() =>
    expect(dataService.addAdminAiGroupMember).toHaveBeenCalledWith(group._id, 'user-id'),
  );
});
it('submits a global user search and resets its pagination', async () => {
  setup();
  await screen.findByRole('combobox', { name: 'com_ai_admin_assign_role user@example.com' });
  await userEvent.type(
    screen.getByRole('searchbox', { name: 'com_access_search_users' }),
    'Employee',
  );
  await userEvent.click(screen.getByRole('button', { name: 'com_ui_search' }));
  await waitFor(() => expect(dataService.getAdminAiUsers).toHaveBeenCalledWith(0, 'Employee'));
});
