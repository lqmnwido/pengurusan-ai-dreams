import { Suspense, useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useParams } from 'react-router-dom';
import { Button, Spinner } from '@librechat/client';
import { ChatProvider } from '@librechat/chat/react';
import { Permissions, PermissionTypes, SystemRoles } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import type { ChatFormValues } from '~/common';
import { useGetEndpointsQuery, useGetStartupConfig } from '~/data-provider';
import useUnifiedSidebarLinks from '~/hooks/Nav/useUnifiedSidebarLinks';
import { ChatFormProvider, ActivePanelProvider } from '~/Providers';
import { useAuthContext, useHasAccess, useLocalize } from '~/hooks';
import OpenSidebar from '~/components/Chat/Menus/OpenSidebar';
import useSidebarState from '~/hooks/Nav/useSidebarState';
import { consoleModules } from '~/components/AI/modules';
import { lazyWithRecovery } from '~/lib/assets/lazy';

const Results = lazyWithRecovery(() => import('~/components/AI/Results'));

const AgentTest = lazyWithRecovery(() => import('~/components/AI/AgentTest'));
const Models = lazyWithRecovery(() => import('~/components/AI/Models'));
const Access = lazyWithRecovery(() => import('~/components/AI/Access'));
const Sources = lazyWithRecovery(() => import('~/components/AI/Sources'));
const Services = lazyWithRecovery(() => import('~/components/AI/Services'));

function Loading() {
  const localize = useLocalize();
  return (
    <div role="status" className="flex items-center gap-2 p-6">
      <Spinner size={20} />
      <span>{localize('com_ui_loading')}</span>
    </div>
  );
}

const Dashboard = lazyWithRecovery(() => import('~/components/Activity/Dashboard'));

export default function Console() {
  const { moduleId, sectionId } = useParams();
  const localize = useLocalize();
  const links = useUnifiedSidebarLinks();
  const { isSmallScreen } = useSidebarState();
  const startup = useGetStartupConfig();
  const endpoints = useGetEndpointsQuery();
  const form = useForm<ChatFormValues>({ defaultValues: { text: '' } });
  const heading = useRef<HTMLHeadingElement>(null);
  const canUseRemote = useHasAccess({
    permissionType: PermissionTypes.REMOTE_AGENTS,
    permission: Permissions.USE,
  });
  const canUseAgents = useHasAccess({
    permissionType: PermissionTypes.AGENTS,
    permission: Permissions.USE,
  });
  const module = consoleModules.find((item) => item.id === moduleId);
  const { user } = useAuthContext();
  const sections = module?.sections.filter(
    (section) => !['operations', 'users'].includes(section.id) || user?.role === SystemRoles.ADMIN,
  );
  const selected = sections?.find((item) => item.id === (sectionId ?? sections[0]?.id));
  const loading = startup.isLoading || endpoints.isLoading;

  useEffect(() => {
    heading.current?.focus();
  }, [moduleId, sectionId]);

  const unavailable = (
    <p role="status" className="text-text-secondary p-4">
      {localize('com_ai_permission_required')}
    </p>
  );
  let content: ReactNode = unavailable;
  if (loading) {
    content = <Loading />;
  } else if (startup.isError || endpoints.isError) {
    content = (
      <div role="alert" className="space-y-3 p-4">
        <p>{localize('com_ai_configuration_error')}</p>
        <Button
          variant="outline"
          onClick={() => {
            void startup.refetch();
            void endpoints.refetch();
          }}
        >
          {localize('com_ui_retry')}
        </Button>
      </div>
    );
  } else if (!module || !selected) {
    content = <p role="status">{localize('com_nav_page_unavailable')}</p>;
  } else if (selected.panel) {
    const panel = links.find((item) => item.id === selected.panel && !item.disabled);
    const Panel = panel?.Component;
    content = Panel ? <Panel /> : unavailable;
  } else if (module.id === 'configuration') {
    if (selected.id === 'models') {
      content = <Models />;
    }
    if (selected.id === 'services') {
      content = canUseAgents ? <Services /> : unavailable;
    }
    if (selected.id === 'operations') {
      content = startup.data?.userActivityEnabled ? (
        <Dashboard maxDays={startup.data.activityDashboardDays} />
      ) : (
        unavailable
      );
    }
  } else if (module.id === 'datasets' && selected.id === 'sources') {
    content = links.some((item) => item.id === 'knowledge-base') ? <Sources /> : unavailable;
  } else if (module.id === 'access') {
    content =
      canUseRemote || selected.id === 'permissions' ? (
        <Access permissions={selected.id === 'permissions'} />
      ) : (
        unavailable
      );
  } else if (module.id === 'testing') {
    content = <Models testing />;
    if (selected.id === 'agents') {
      content = canUseAgents ? <AgentTest /> : unavailable;
    }
    if (selected.id === 'results') content = <Results />;
  }

  const panel = (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto p-4 md:p-6">
      <Suspense fallback={<Loading />}>{content}</Suspense>
    </div>
  );
  return (
    <main className="bg-surface-primary text-text-primary flex h-full min-h-0 w-full min-w-0 flex-col">
      <header className="border-border-light shrink-0 space-y-3 border-b px-4 pt-4 pb-3 md:px-6">
        <div className="flex items-center gap-3">
          {isSmallScreen && <OpenSidebar />}
          <h1 ref={heading} tabIndex={-1} className="text-xl font-semibold focus:outline-hidden">
            {localize(module?.title ?? 'com_nav_control_panel')}
          </h1>
        </div>
        {module && (
          <nav aria-label={localize('com_ai_submodules')} className="flex gap-1 overflow-x-auto">
            {sections?.map((section) => (
              <Button
                key={section.id}
                asChild
                variant={selected?.id === section.id ? 'secondary' : 'ghost'}
                size="sm"
                className="shrink-0"
              >
                <Link
                  to={`/ai/${module.id}/${section.id}`}
                  aria-current={selected?.id === section.id ? 'page' : undefined}
                >
                  {localize(section.title)}
                </Link>
              </Button>
            ))}
          </nav>
        )}
      </header>
      {module?.id === 'testing' ? (
        panel
      ) : (
        <ChatFormProvider {...form}>
          <ChatProvider index={0}>
            <ActivePanelProvider>{panel}</ActivePanelProvider>
          </ChatProvider>
        </ChatFormProvider>
      )}
    </main>
  );
}
