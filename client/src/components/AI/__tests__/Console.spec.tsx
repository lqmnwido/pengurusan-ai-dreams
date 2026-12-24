import { Wrench } from 'lucide-react';
import userEvent from '@testing-library/user-event';
import { SystemRoles } from 'librechat-data-provider';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { NavLink } from '~/common';
import { consoleModules, getConsoleLinks, getConsoleModule, getModelTestPath } from '../modules';
import Console from '~/routes/Console';

let mockRole: string;
let mockSuperAdmin = false;
const mockLinks: NavLink[] = [];
const mockStartup = { isLoading: false, isError: false, data: {}, refetch: jest.fn() };
const mockEndpoints = { isLoading: false, isError: false, data: {}, refetch: jest.fn() };

jest.mock('~/hooks', () => ({
  useAuthContext: () => ({ user: { role: mockRole, isSuperAdmin: mockSuperAdmin } }),
  useLocalize: () => (key: string) => key,
  useHasAccess: () => false,
}));
jest.mock('~/hooks/Nav/useUnifiedSidebarLinks', () => ({
  __esModule: true,
  default: () => mockLinks,
}));
jest.mock('~/hooks/Nav/useSidebarState', () => ({
  __esModule: true,
  default: () => ({ isSmallScreen: false }),
}));
jest.mock('~/data-provider', () => ({
  useGetStartupConfig: () => mockStartup,
  useGetEndpointsQuery: () => mockEndpoints,
}));
jest.mock('@librechat/chat/react', () => ({
  ChatProvider: ({ children }: { children: ReactNode }) => children,
}));
jest.mock('~/Providers', () => ({
  ChatFormProvider: ({ children }: { children: ReactNode }) => children,
  ActivePanelProvider: ({ children }: { children: ReactNode }) => children,
}));
jest.mock('~/components/Chat/Menus/OpenSidebar', () => ({ __esModule: true, default: () => null }));
jest.mock('../Parameters', () => () => <div>{'Model parameters'}</div>);
jest.mock('../Models', () => ({ __esModule: true, default: () => <div>{'Model catalogue'}</div> }));
jest.mock('../Access', () => ({ __esModule: true, default: () => <div>{'API credentials'}</div> }));

function setup(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/ai/:moduleId/:sectionId?" element={<Console />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mockRole = SystemRoles.USER;
  mockSuperAdmin = false;
  mockLinks.length = 0;
  mockStartup.isLoading = false;
  mockStartup.isError = false;
  mockEndpoints.isLoading = false;
  mockEndpoints.isError = false;
});

describe('five-module AI console', () => {
  it('opens parameters without a chat sidebar link', async () => {
    setup('/ai/configuration/parameters');
    expect(await screen.findByText('Model parameters')).toBeVisible();
  });

  it('groups existing panels into exactly five modules and preserves personal chat features', () => {
    const links = getConsoleLinks([
      { id: 'conversations', title: 'com_ui_chat_history', icon: Wrench },
      { id: 'mcp-builder', title: 'com_nav_setting_mcp', icon: Wrench },
      { id: 'memories', title: 'com_ui_memories', icon: Wrench },
    ]);
    expect(links.map((link) => link.id)).toEqual([
      'conversations',
      'ai-configuration',
      'ai-prompts',
      'ai-datasets',
      'ai-access',
      'ai-testing',
      'memories',
    ]);
    expect(consoleModules).toHaveLength(5);
    expect(consoleModules[0].sections.some((section) => section.id === 'pipelines')).toBe(true);
    expect(consoleModules[0].sections.some((section) => section.id === 'schedules')).toBe(false);
    expect(getConsoleModule('/control/schedules')).toBe('configuration');
    expect(getConsoleModule('/ai/configuration/tools')).toBe('configuration');
    expect(getConsoleModule('/control/mcp-builder')).toBe('configuration');
    expect(getConsoleModule('/prompts/existing')).toBe('prompts');
    expect(getConsoleModule('/control/knowledge-base')).toBe('datasets');
    expect(getConsoleModule('/ai/not-a-module')).toBeUndefined();
  });

  it('hides Operations and blocks direct access for non-admins with Insights access', () => {
    mockLinks.push({ id: 'insights', title: 'com_insights_navigation', icon: Wrench });
    setup('/ai/configuration/operations');
    expect(screen.queryByRole('link', { name: 'com_ai_operations' })).not.toBeInTheDocument();
    expect(screen.queryByText('com_ai_operations_description')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('com_nav_page_unavailable');
  });

  it.each(['users', 'permissions'])('keeps ordinary admins out of %s', (section) => {
    mockRole = SystemRoles.ADMIN;
    setup('/ai/access/' + section);
    expect(screen.getByRole('status')).toHaveTextContent('com_nav_page_unavailable');
    expect(screen.queryByRole('link', { name: 'com_ai_admin_title' })).not.toBeInTheDocument();
  });
  it('keeps admin operations and user management available to super admins', async () => {
    mockRole = SystemRoles.ADMIN;
    mockSuperAdmin = true;
    mockLinks.push({
      id: 'user-roles',
      title: 'com_ai_admin_title',
      icon: Wrench,
      Component: () => <div>{'Manage accounts'}</div>,
    });
    setup('/ai/access/users');
    expect(await screen.findByText('Manage accounts')).toBeVisible();
    expect(screen.getByRole('link', { name: 'com_ai_permissions' })).toBeVisible();
  });
  it('allows admins to open Operations even when User Activity is disabled', () => {
    mockRole = SystemRoles.ADMIN;
    setup('/ai/configuration/operations');
    expect(screen.getByRole('link', { name: 'com_ai_operations' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('status')).toHaveTextContent('com_ai_permission_required');
  });

  it('opens the model catalogue from a direct module URL', async () => {
    setup('/ai/configuration');
    expect(await screen.findByText('Model catalogue')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('com_ai_configuration');
    expect(screen.getByRole('link', { name: 'com_ai_models' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('opens an authorized existing panel and preserves browser-addressable submodules', async () => {
    mockLinks.push({
      id: 'mcp-builder',
      title: 'com_nav_setting_mcp',
      icon: Wrench,
      Component: () => <div>{'Live MCP editor'}</div>,
    });
    setup('/ai/configuration');
    await userEvent.setup().click(screen.getByRole('link', { name: 'com_ai_tools' }));
    expect(await screen.findByText('Live MCP editor')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'com_ai_tools' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('does not mount a feature denied by the existing permission-filtered catalogue', () => {
    setup('/ai/configuration/tools');
    expect(screen.getByRole('status')).toHaveTextContent('com_ai_permission_required');
    expect(screen.queryByText('Live MCP editor')).not.toBeInTheDocument();
  });

  it('does not mount credential management without remote-agent permission', () => {
    setup('/ai/access/credentials');
    expect(screen.getByRole('status')).toHaveTextContent('com_ai_permission_required');
    expect(screen.queryByText('API credentials')).not.toBeInTheDocument();
  });

  it('waits for configuration before mounting feature panels', () => {
    mockStartup.isLoading = true;
    setup('/ai/configuration');
    expect(screen.getByRole('status')).toHaveTextContent('com_ui_loading');
    expect(screen.queryByText('Model catalogue')).not.toBeInTheDocument();
  });

  it('provides recovery when startup configuration fails', async () => {
    mockStartup.isError = true;
    setup('/ai/configuration');
    expect(screen.getByRole('alert')).toHaveTextContent('com_ai_configuration_error');
    await userEvent.setup().click(screen.getByRole('button', { name: 'com_ui_retry' }));
    expect(mockStartup.refetch).toHaveBeenCalled();
    expect(mockEndpoints.refetch).toHaveBeenCalled();
  });

  it('rejects unknown sections instead of falling back to an unrelated editor', () => {
    setup('/ai/configuration/not-a-section');
    expect(screen.getByRole('status')).toHaveTextContent('com_nav_page_unavailable');
    expect(screen.queryByText('Model catalogue')).not.toBeInTheDocument();
  });

  it('encodes provider and exact model identifiers in playground links', () => {
    const path = getModelTestPath('ANM & Vision', 'Qwen/Qwen2.5-VL-7B-Instruct');
    expect(path).toMatch(/^\/ai\/testing\/playground\?/);
    const query = new URL(path, 'https://example.test').searchParams;
    expect(query.get('endpoint')).toBe('ANM & Vision');
    expect(query.get('model')).toBe('Qwen/Qwen2.5-VL-7B-Instruct');
  });
});

it('redirects the old configuration schedules URL to Pipeline', async () => {
  setup('/ai/configuration/schedules');
  expect(await screen.findByRole('link', { name: 'com_pipeline_title' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});
