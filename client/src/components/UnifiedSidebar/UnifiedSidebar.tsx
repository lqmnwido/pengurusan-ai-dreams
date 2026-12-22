import { useCallback, useEffect, useRef, memo } from 'react';
import { useAtom } from 'jotai';
import { ArrowLeft, X } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { pxToRem, IconButton, useMediaQuery } from '@librechat/client';
import {
  MOBILE_DRAWER_TRANSITION,
  MOBILE_DRAWER_WIDTH,
  MOBILE_DRAWER_ID,
  DRAWER_UNPAINTED,
  DRAWER_Z_INDEX,
  COLLAPSED_WIDTH,
} from './constants';
import { filesDialogTriggerAtom, showFilesDialogAtom } from '~/store/filesDialog';
import { MyFilesModal } from '~/components/Chat/Input/Files/MyFilesModal';
import useUnifiedSidebarLinks from '~/hooks/Nav/useUnifiedSidebarLinks';
import useSidebarToggle from '~/hooks/Nav/useSidebarToggle';
import useSidebarState from '~/hooks/Nav/useSidebarState';
import { getConsoleLinks } from '~/components/AI/modules';
import History, { historyOpenAtom } from './History';
import Navigation from './Navigation';
import { useLocalize } from '~/hooks';
import { cn } from '~/utils';

function UnifiedSidebar({ isSliding = false }: { isSliding?: boolean }) {
  const localize = useLocalize();
  const location = useLocation();
  const lastChatPath = useRef('/c/new');
  const isChatRoute = location.pathname === '/c' || location.pathname.startsWith('/c/');
  if (isChatRoute) {
    lastChatPath.current = location.pathname + location.search;
  }
  const [historyOpen, setHistoryOpen] = useAtom(historyOpenAtom);
  const { isSmallScreen, expanded } = useSidebarState();
  const { setSidebarOpen } = useSidebarToggle();
  const prefersReducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const links = useUnifiedSidebarLinks();
  const historyLink = links.find((link) => link.id === 'conversations');
  const historyVisible =
    isChatRoute && historyOpen && historyLink != null && (!isSmallScreen || expanded);
  const navigationWidth = expanded ? 248 : COLLAPSED_WIDTH;
  const sidebarWidth = historyVisible ? navigationWidth + 320 : navigationWidth;
  const [showFiles, setShowFiles] = useAtom(showFilesDialogAtom);
  const [filesDialogTrigger, setFilesDialogTrigger] = useAtom(filesDialogTriggerAtom);
  const handleClose = useCallback(() => setSidebarOpen(false), [setSidebarOpen]);
  const handleExpand = useCallback(() => setSidebarOpen(true), [setSidebarOpen]);

  useEffect(() => {
    if (!isSmallScreen || !expanded) {
      return;
    }
    const handler = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        !event.defaultPrevented &&
        !document.querySelector('[role="menu"]:not([hidden])')
      ) {
        handleClose();
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [isSmallScreen, expanded, handleClose]);

  const closeFiles = useCallback(
    (open: boolean) => {
      setShowFiles(open);
      if (!open) {
        setFilesDialogTrigger(null);
      }
    },
    [setFilesDialogTrigger, setShowFiles],
  );

  return (
    <>
      <aside
        id={isSmallScreen ? MOBILE_DRAWER_ID : undefined}
        aria-label={localize('com_nav_control_panel')}
        className={cn(
          'border-border-light bg-surface-sidebar flex h-full shrink-0 overflow-hidden border-e',
          isSmallScreen
            ? 'absolute inset-y-0 inset-s-0 flex touch-pan-y touch-pinch-zoom flex-col'
            : 'relative transition-all duration-300 ease-out motion-reduce:transition-none',
          isSmallScreen && !expanded && '-translate-x-full rtl:translate-x-full',
        )}
        style={
          isSmallScreen
            ? {
                width: MOBILE_DRAWER_WIDTH,
                transition: prefersReducedMotion ? undefined : MOBILE_DRAWER_TRANSITION,
                zIndex: DRAWER_Z_INDEX,
                visibility: expanded || isSliding ? undefined : DRAWER_UNPAINTED,
              }
            : {
                width: pxToRem(sidebarWidth),
              }
        }
        inert={isSmallScreen && !expanded ? '' : undefined}
      >
        {(!isSmallScreen || !historyVisible) && (
          <div
            data-theme-region="sidebar"
            className="h-full min-h-0 shrink-0"
            style={{ width: isSmallScreen ? '100%' : pxToRem(navigationWidth) }}
          >
            <Navigation
              links={getConsoleLinks(links)}
              expanded={expanded}
              mobile={isSmallScreen}
              onClose={handleClose}
              onExpand={handleExpand}
              historyOpen={historyOpen}
              onHistoryOpenChange={setHistoryOpen}
              chatPath={lastChatPath.current}
            />
          </div>
        )}
        {historyVisible && (
          <nav
            id="sidebar-chat-history"
            data-theme-region="history"
            aria-label={localize('com_ui_chat_history')}
            className="border-border-light bg-surface-tertiary text-text-primary flex h-full min-h-0 min-w-0 flex-1 flex-col border-s"
          >
            <div className="flex h-14 shrink-0 items-center gap-2 px-3">
              {isSmallScreen && (
                <IconButton
                  variant="ghost"
                  size="md"
                  label={localize('com_nav_control_panel')}
                  onClick={() => setHistoryOpen(false)}
                >
                  <ArrowLeft className="size-5 rtl:-scale-x-100" aria-hidden="true" />
                </IconButton>
              )}
              <span className="flex-1 text-sm font-medium">{localize('com_ui_chat_history')}</span>
              <IconButton
                variant="ghost"
                size="md"
                label={localize('com_nav_close_sidebar')}
                data-testid="close-history-button"
                onClick={isSmallScreen ? handleClose : () => setHistoryOpen(false)}
              >
                <X className="size-5" aria-hidden="true" />
              </IconButton>
            </div>
            <div className="min-h-0 flex-1">
              <History link={historyLink} mobile={isSmallScreen} />
            </div>
          </nav>
        )}
      </aside>
      {showFiles && (
        <MyFilesModal
          open={showFiles}
          onOpenChange={closeFiles}
          triggerRef={filesDialogTrigger ?? undefined}
        />
      )}
    </>
  );
}

export default memo(UnifiedSidebar);
