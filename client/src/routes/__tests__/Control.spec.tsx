import { useState } from 'react';
import userEvent from '@testing-library/user-event';
import { render, screen } from '@testing-library/react';
import { BookOpen, MessagesSquare, Wrench } from 'lucide-react';
import { MemoryRouter, Routes, Route, useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { NavLink } from '~/common';
import Navigation from '~/components/UnifiedSidebar/Navigation';
import Control from '../Control';

const mockLinks: NavLink[] = [
  {
    id: 'conversations',
    title: 'com_ui_chat_history',
    icon: MessagesSquare,
    Component: () => <div>{'Original conversation list'}</div>,
  },
  {
    id: 'knowledge-base',
    title: 'com_ui_knowledge_base',
    icon: BookOpen,
    Component: () => <div>{'Knowledge workspace'}</div>,
  },
  {
    id: 'mcp-builder',
    title: 'com_nav_setting_mcp',
    icon: Wrench,
    Component: () => <div>{'MCP workspace'}</div>,
  },
];
const mockState = { expanded: true, isSmallScreen: false };
const mockConfig = { isLoading: false };

jest.mock('~/hooks/Nav/useUnifiedSidebarLinks', () => ({
  __esModule: true,
  default: () => mockLinks,
}));
jest.mock('~/hooks/Nav/useSidebarState', () => ({
  __esModule: true,
  default: () => mockState,
}));
jest.mock('~/hooks', () => ({ useLocalize: () => (key: string) => key }));
jest.mock('~/data-provider', () => ({
  useGetEndpointsQuery: () => mockConfig,
  useGetStartupConfig: () => mockConfig,
}));
jest.mock('@librechat/chat/react', () => ({
  ChatProvider: ({ children }: { children: ReactNode }) => children,
}));
jest.mock('~/Providers', () => ({
  ChatFormProvider: ({ children }: { children: ReactNode }) => children,
  ActivePanelProvider: ({ children }: { children: ReactNode }) => children,
}));
jest.mock('~/components/Nav/AgentMarketplaceButton', () => () => null);
jest.mock('~/components/Nav/AccountSettings', () => () => <div>{'Account'}</div>);
jest.mock('~/components/UnifiedSidebar/History', () => ({
  __esModule: true,
  default: ({ link }: { link: NavLink }) => {
    const Component = link.Component;
    return <section aria-label={link.title}>{Component && <Component />}</section>;
  },
}));
jest.mock('~/components/Chat/Menus/OpenSidebar', () => ({
  __esModule: true,
  default: () => <button>{'Open navigation'}</button>,
  CLOSE_SIDEBAR_ID: 'close-sidebar-button',
  OPEN_SIDEBAR_ID: 'open-sidebar-button',
}));
jest.mock('~/hooks/Conversations/useNewChat', () => ({
  __esModule: true,
  default: () => ({ handleNewChatClick: jest.fn() }),
}));

function Back() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>{'Back'}</button>;
}

function HistoryNavigation({ mobile }: { mobile: boolean }) {
  const [historyOpen, setHistoryOpen] = useState(true);
  return (
    <Navigation
      links={mockLinks}
      expanded
      mobile={mobile}
      onClose={jest.fn()}
      historyOpen={historyOpen}
      onHistoryOpenChange={setHistoryOpen}
      chatPath="/c/previous"
    />
  );
}

function setup(path = '/c/new', mobile = false) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <HistoryNavigation mobile={mobile} />
      <Back />
      <Routes>
        <Route path="/c/:conversationId" element={<div>{'Chatbot composer'}</div>} />
        <Route path="/control/:panelId" element={<Control />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mockConfig.isLoading = false;
  mockState.expanded = true;
  mockState.isSmallScreen = false;
});

describe('full-page control navigation', () => {
  it('keeps the labelled history list beside the chatbot and toggles only that list', async () => {
    const user = userEvent.setup();
    setup();
    const history = screen.getByRole('button', { name: 'com_ui_chat_history' });
    expect(history).toHaveTextContent('com_ui_chat_history');
    expect(screen.getByText('Original conversation list')).toBeInTheDocument();
    expect(screen.getByText('Chatbot composer')).toBeInTheDocument();
    await user.click(history);
    expect(history).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Original conversation list')).not.toBeInTheDocument();
    expect(screen.getByText('Chatbot composer')).toBeInTheDocument();
  });

  it('returns from a full-page menu to chat with the sidebar history open', async () => {
    const user = userEvent.setup();
    setup('/control/mcp-builder');
    expect(screen.getByText('MCP workspace')).toBeInTheDocument();
    expect(screen.queryByText('Original conversation list')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'com_ui_chat_history' }));
    expect(screen.getByText('Chatbot composer')).toBeInTheDocument();
    expect(screen.getByText('Original conversation list')).toBeInTheDocument();
    expect(screen.queryByText('MCP workspace')).not.toBeInTheDocument();
  });

  it('redirects the former full-page history URL back to chat', () => {
    setup('/control/conversations');
    expect(screen.getByText('Chatbot composer')).toBeInTheDocument();
    expect(screen.queryByRole('main')).not.toBeInTheDocument();
  });
  it('shows labels and replaces the chatbot with the selected workspace, preserving browser back', async () => {
    const user = userEvent.setup();
    setup();
    const knowledge = screen.getByRole('link', { name: 'com_ui_knowledge_base' });
    expect(knowledge).toHaveAttribute('href', '/control/knowledge-base');
    expect(knowledge).toHaveTextContent('com_ui_knowledge_base');
    await user.click(knowledge);
    expect(screen.getByRole('main')).toHaveTextContent('Knowledge workspace');
    expect(screen.queryByText('Chatbot composer')).not.toBeInTheDocument();
    expect(knowledge).toHaveAttribute('aria-current', 'page');
    await user.click(screen.getByRole('link', { name: 'com_nav_setting_mcp' }));
    expect(screen.getByRole('main')).toHaveTextContent('MCP workspace');
    expect(screen.queryByText('Knowledge workspace')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('main')).toHaveTextContent('Knowledge workspace');
  });

  it('opens a direct workspace URL with navigation available on mobile', () => {
    mockState.expanded = false;
    mockState.isSmallScreen = true;
    setup('/control/mcp-builder');
    expect(screen.getByRole('main')).toHaveTextContent('MCP workspace');
    expect(screen.getByRole('button', { name: 'Open navigation' })).toBeInTheDocument();
  });

  it('does not mount unavailable or denied panels from a direct URL', () => {
    setup('/control/not-granted');
    expect(screen.getByRole('main')).toHaveTextContent('com_nav_page_unavailable');
    expect(screen.queryByText('Knowledge workspace')).not.toBeInTheDocument();
    expect(screen.queryByText('MCP workspace')).not.toBeInTheDocument();
  });

  it('shows loading while configuration and permissions are being resolved', () => {
    mockConfig.isLoading = true;
    setup('/control/knowledge-base');
    expect(screen.getByRole('status')).toHaveTextContent('com_ui_loading');
    expect(screen.queryByText('Knowledge workspace')).not.toBeInTheDocument();
  });

  it('closes mobile navigation after selecting a workspace', async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    render(
      <MemoryRouter>
        <Navigation links={mockLinks} expanded mobile onClose={onClose} />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole('link', { name: 'com_ui_knowledge_base' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps focus on the icon rail toggle when desktop navigation closes', () => {
    const view = (expanded: boolean) => (
      <MemoryRouter>
        <Navigation links={mockLinks} expanded={expanded} mobile={false} onClose={jest.fn()} />
      </MemoryRouter>
    );
    const { rerender } = render(view(true));
    rerender(view(false));
    expect(screen.getByRole('button', { name: 'com_nav_open_sidebar' })).toHaveFocus();
  });

  it('keeps collapsed icons accessible, hides labels, and expands to open history', async () => {
    const user = userEvent.setup();
    const onExpand = jest.fn();
    const onHistoryOpenChange = jest.fn();
    render(
      <MemoryRouter initialEntries={['/c/new']}>
        <Navigation
          links={mockLinks}
          expanded={false}
          mobile={false}
          onClose={jest.fn()}
          onExpand={onExpand}
          historyOpen
          onHistoryOpenChange={onHistoryOpenChange}
        />
      </MemoryRouter>,
    );
    const knowledge = screen.getByRole('link', { name: 'com_ui_knowledge_base' });
    expect(knowledge).toBeVisible();
    expect(knowledge).toHaveTextContent('');
    expect(knowledge).toHaveAttribute('href', '/control/knowledge-base');
    expect(screen.queryByText('Original conversation list')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'com_nav_open_sidebar' }));
    expect(onExpand).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'com_ui_chat_history' }));
    expect(onExpand).toHaveBeenCalledTimes(2);
    expect(onHistoryOpenChange).toHaveBeenCalledWith(true);
  });
});
