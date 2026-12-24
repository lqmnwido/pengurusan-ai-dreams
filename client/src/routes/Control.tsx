import { Suspense, useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { Spinner } from '@librechat/client';
import { ChatProvider } from '@librechat/chat/react';
import { Navigate, useParams } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { ChatFormValues } from '~/common';
import { useGetEndpointsQuery, useGetStartupConfig } from '~/data-provider';
import useUnifiedSidebarLinks from '~/hooks/Nav/useUnifiedSidebarLinks';
import { ChatFormProvider, ActivePanelProvider } from '~/Providers';
import OpenSidebar from '~/components/Chat/Menus/OpenSidebar';
import useSidebarState from '~/hooks/Nav/useSidebarState';
import { useLocalize } from '~/hooks';

function Loading() {
  const localize = useLocalize();
  return (
    <div role="status" className="flex flex-1 items-center justify-center gap-2 p-6">
      <Spinner size={20} />
      <span>{localize('com_ui_loading')}</span>
    </div>
  );
}

export default function Control() {
  const { panelId } = useParams();
  const localize = useLocalize();
  const links = useUnifiedSidebarLinks();
  const { isSmallScreen } = useSidebarState();
  const startup = useGetStartupConfig();
  const endpoints = useGetEndpointsQuery();
  const form = useForm<ChatFormValues>({ defaultValues: { text: '' } });
  const heading = useRef<HTMLHeadingElement>(null);
  const link = links.find((item) => item.id === panelId && item.Component && !item.disabled);
  const Panel = link?.Component;
  const loading = startup.isLoading || endpoints.isLoading;

  useEffect(() => {
    heading.current?.focus();
  }, [panelId]);

  if (panelId === 'schedules') {
    return <Navigate to="/ai/configuration/pipelines" replace />;
  }

  if (panelId === 'conversations') {
    return <Navigate to="/c/new" replace />;
  }

  let content: ReactNode = (
    <p role="status" className="text-text-secondary p-6">
      {localize('com_nav_page_unavailable')}
    </p>
  );
  if (loading) {
    content = <Loading />;
  } else if (Panel) {
    content = (
      <ChatFormProvider {...form}>
        <ChatProvider index={0}>
          <ActivePanelProvider>
            <div className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto px-4 py-4 md:px-6">
              <Suspense fallback={<Loading />}>
                <Panel key={panelId} />
              </Suspense>
            </div>
          </ActivePanelProvider>
        </ChatProvider>
      </ChatFormProvider>
    );
  }

  return (
    <main className="bg-surface-primary text-text-primary flex h-full min-h-0 w-full min-w-0 flex-col">
      <header className="border-border-light flex shrink-0 items-center gap-3 border-b px-4 py-4 md:px-6">
        {isSmallScreen && <OpenSidebar />}
        <h1 ref={heading} tabIndex={-1} className="text-xl font-semibold focus:outline-hidden">
          {localize(link?.title ?? 'com_nav_control_panel')}
        </h1>
      </header>
      {content}
    </main>
  );
}
