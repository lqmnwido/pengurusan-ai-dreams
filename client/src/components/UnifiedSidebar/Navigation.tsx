import { useEffect, useRef, Suspense } from 'react';
import { ChevronRight, SquarePen, Sidebar } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Button, Skeleton, IconButton, TooltipAnchor } from '@librechat/client';
import type { ReactElement } from 'react';
import type { PhysicalSide } from '~/hooks/Nav/useDirection';
import type { NavLink } from '~/common';
import AgentMarketplaceButton from '~/components/Nav/AgentMarketplaceButton';
import { CLOSE_SIDEBAR_ID } from '~/components/Chat/Menus/OpenSidebar';
import useDirection, { inlineSide } from '~/hooks/Nav/useDirection';
import { getConsoleModule } from '~/components/AI/modules';
import useNewChat from '~/hooks/Conversations/useNewChat';
import { getPanelPath } from '~/hooks/Nav/routePanels';
import { lazyWithRecovery } from '~/lib/assets/lazy';
import { useLocalize } from '~/hooks';
import { cn } from '~/utils';

const AccountSettings = lazyWithRecovery(() => import('~/components/Nav/AccountSettings'));

function NavigationItem({
  compact,
  label,
  side,
  children,
}: {
  compact: boolean;
  label: string;
  side: PhysicalSide;
  children: ReactElement;
}) {
  if (!compact) {
    return children;
  }
  return <TooltipAnchor description={label} side={side} render={children} />;
}

export default function Navigation({
  links,
  expanded,
  mobile,
  onClose,
  onExpand,
  historyOpen = false,
  onHistoryOpenChange,
  chatPath = '/c/new',
}: {
  links: NavLink[];
  expanded: boolean;
  mobile: boolean;
  onClose: () => void;
  onExpand?: () => void;
  historyOpen?: boolean;
  onHistoryOpenChange?: (open: boolean) => void;
  chatPath?: string;
}) {
  const localize = useLocalize();
  const location = useLocation();
  const navigate = useNavigate();
  const isChatRoute = location.pathname === '/c' || location.pathname.startsWith('/c/');
  const compact = !mobile && !expanded;
  const tooltipSide = inlineSide(useDirection(), 'end');
  const actionSize = compact ? 'icon' : 'row';
  const actionClass = compact ? 'size-9 shrink-0' : 'min-w-0 w-full shrink-0 justify-start';
  const toggleLabel = localize(expanded ? 'com_nav_close_sidebar' : 'com_nav_open_sidebar');
  const closeRef = useRef<HTMLButtonElement>(null);
  const wasExpanded = useRef(expanded);
  const { handleNewChatClick } = useNewChat({ onNewChat: mobile ? onClose : undefined });

  useEffect(() => {
    if ((mobile && expanded) || (!mobile && wasExpanded.current && !expanded)) {
      closeRef.current?.focus();
    }
    wasExpanded.current = expanded;
  }, [mobile, expanded]);

  const onNavigate = (event?: React.MouseEvent) => {
    if (event && (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey)) {
      return;
    }
    if (mobile) {
      onClose();
    }
  };

  return (
    <div
      className={
        compact
          ? 'bg-surface-sidebar text-text-primary flex h-full min-h-0 w-full flex-col gap-3 p-2 transition-all duration-300 ease-out motion-reduce:transition-none'
          : 'bg-surface-sidebar text-text-primary flex h-full min-h-0 w-full flex-col gap-3 p-3 transition-all duration-300 ease-out motion-reduce:transition-none'
      }
    >
      <div
        className={cn(
          'relative shrink-0 transition-all duration-300 ease-out motion-reduce:transition-none',
          compact ? 'h-20' : 'h-9',
        )}
      >
        <div
          aria-hidden={compact}
          className={cn(
            'pointer-events-none absolute inset-x-0 top-0 pe-12 transition-opacity duration-200 motion-reduce:transition-none',
            compact ? 'opacity-0' : 'opacity-100',
          )}
        >
          <img
            src="assets/dreams-wordmark.png"
            alt={compact ? '' : localize('com_ui_logo', { 0: 'D-ReAMS' })}
            width={1101}
            height={198}
            className="h-8 w-full object-contain object-left rtl:object-right"
          />
        </div>
        <img
          src="assets/dreams-mark.png"
          alt={compact ? localize('com_ui_logo', { 0: 'D-ReAMS' }) : ''}
          aria-hidden={!compact}
          width={32}
          height={32}
          className={cn(
            'pointer-events-none absolute inset-s-0 top-0 size-8 object-contain transition-opacity duration-200 motion-reduce:transition-none',
            compact ? 'opacity-100' : 'opacity-0',
          )}
        />
        <div
          className={cn(
            'absolute inset-e-0 transition-all duration-300 ease-out motion-reduce:transition-none',
            compact ? 'top-11' : 'top-0',
          )}
        >
          <NavigationItem compact={compact} label={toggleLabel} side={tooltipSide}>
            <IconButton
              ref={closeRef}
              id={expanded ? CLOSE_SIDEBAR_ID : undefined}
              data-testid={expanded ? 'close-sidebar-button' : 'rail-open-sidebar-button'}
              variant="ghost"
              size="md"
              shape="control"
              label={toggleLabel}
              aria-expanded={expanded}
              aria-controls="chat-history-nav"
              onClick={expanded ? onClose : onExpand}
            >
              <Sidebar className="size-5 shrink-0 rtl:-scale-x-100" aria-hidden="true" />
            </IconButton>
          </NavigationItem>
        </div>
      </div>
      <div className="border-border-light border-b pb-3">
        <NavigationItem compact={compact} label={localize('com_ui_new_chat')} side={tooltipSide}>
          <Button asChild variant="nav" size={actionSize} className={actionClass}>
            <Link
              to="/c/new"
              aria-label={localize('com_ui_new_chat')}
              onClick={handleNewChatClick}
              data-testid="new-chat-button"
            >
              <SquarePen className="size-5 shrink-0" aria-hidden="true" />
              {!compact && <span>{localize('com_ui_new_chat')}</span>}
            </Link>
          </Button>
        </NavigationItem>
        <AgentMarketplaceButton layout={compact ? 'icon' : 'row'} onNavigate={onNavigate} />
      </div>
      <nav
        id="chat-history-nav"
        aria-label={localize('com_nav_control_panel')}
        className={cn(
          'flex min-h-0 min-w-0 flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto overscroll-contain',
          !compact && 'scrollbar-gutter-stable pe-2',
        )}
      >
        {links.map((link) => {
          const path = getPanelPath(link.id);
          let active = location.pathname === path;
          if (link.id.startsWith('ai-')) {
            active = getConsoleModule(location.pathname) === link.id.slice(3);
          }
          if (link.id === 'insights') {
            active = location.pathname.startsWith('/insights');
          } else if (link.id === 'admin-activity') {
            active = location.pathname.startsWith('/admin/activity');
          } else if (link.id === 'skills' || link.id === 'prompts') {
            active = active || location.pathname.startsWith(`/${link.id}/`);
          }
          const label = localize(link.title);
          const content = (
            <>
              <link.icon className="size-5 shrink-0" aria-hidden="true" />
              {!compact && <span className="min-w-0 text-start whitespace-nowrap">{label}</span>}
            </>
          );

          if (link.id === 'conversations') {
            const visible = isChatRoute && historyOpen;
            return (
              <NavigationItem key={link.id} compact={compact} label={label} side={tooltipSide}>
                <Button
                  type="button"
                  variant="nav"
                  size={actionSize}
                  className={actionClass}
                  aria-label={label}
                  aria-expanded={visible}
                  aria-controls="sidebar-chat-history"
                  aria-pressed={visible}
                  data-testid="nav-panel-conversations"
                  onClick={() => {
                    onHistoryOpenChange?.(!isChatRoute || !historyOpen);
                    if (!isChatRoute) {
                      navigate(chatPath);
                    }
                  }}
                >
                  {content}
                  {!compact && (
                    <ChevronRight
                      className={cn(
                        'ms-auto size-4 shrink-0 rtl:-scale-x-100',
                        visible && 'rotate-180',
                      )}
                      aria-hidden="true"
                    />
                  )}
                </Button>
              </NavigationItem>
            );
          }

          if ((link.Component || link.id.startsWith('ai-')) && !link.disabled) {
            return (
              <NavigationItem key={link.id} compact={compact} label={label} side={tooltipSide}>
                <Button asChild variant="nav" size={actionSize} className={actionClass}>
                  <Link
                    to={path}
                    aria-label={label}
                    aria-current={active ? 'page' : undefined}
                    data-testid={`nav-panel-${link.id}`}
                    onClick={onNavigate}
                  >
                    {content}
                  </Link>
                </Button>
              </NavigationItem>
            );
          }

          return (
            <NavigationItem key={link.id} compact={compact} label={label} side={tooltipSide}>
              <Button
                variant="nav"
                size={actionSize}
                className={actionClass}
                aria-label={label}
                aria-current={active ? 'page' : undefined}
                disabled={link.disabled}
                data-testid={`nav-panel-${link.id}`}
                onClick={(event) => {
                  link.onClick?.(event);
                  onNavigate();
                }}
              >
                {content}
              </Button>
            </NavigationItem>
          );
        })}
      </nav>
      <div className="border-border-light border-t pt-3">
        <Suspense fallback={<Skeleton className="h-9 w-full rounded-lg" />}>
          <AccountSettings collapsed={compact} />
        </Suspense>
      </div>
    </div>
  );
}
