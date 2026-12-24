import { Suspense, useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { ArrowUpRight } from 'lucide-react';
import { Button, Spinner } from '@librechat/client';
import { ChatProvider } from '@librechat/chat/react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Permissions, PermissionTypes, SystemRoles } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import type { TranslationKeys } from '~/hooks';
import type { ChatFormValues } from '~/common';
import { useGetEndpointsQuery, useGetStartupConfig } from '~/data-provider';
import useUnifiedSidebarLinks from '~/hooks/Nav/useUnifiedSidebarLinks';
import { ChatFormProvider, ActivePanelProvider } from '~/Providers';
import { useAuthContext, useHasAccess, useLocalize } from '~/hooks';
import OpenSidebar from '~/components/Chat/Menus/OpenSidebar';
import Navigation from '~/components/AI/workspace/Navigation';
import useSidebarState from '~/hooks/Nav/useSidebarState';
import { consoleModules } from '~/components/AI/modules';
import { lazyWithRecovery } from '~/lib/assets/lazy';
import Find from '~/components/AI/workspace/Find';

const Parameters = lazyWithRecovery(() => import('~/components/AI/Parameters'));
const Prompts = lazyWithRecovery(() => import('~/components/AI/Prompts'));
const Results = lazyWithRecovery(() => import('~/components/AI/Results'));

const AgentTest = lazyWithRecovery(() => import('~/components/AI/AgentTest'));
const Models = lazyWithRecovery(() => import('~/components/AI/Models'));
const Access = lazyWithRecovery(() => import('~/components/AI/Access'));
const Sources = lazyWithRecovery(() => import('~/components/AI/Sources'));
const Pipelines = lazyWithRecovery(() => import('~/components/AI/Pipelines'));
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
  const canCreateAgents = useHasAccess({
    permissionType: PermissionTypes.AGENTS,
    permission: Permissions.CREATE,
  });
  const module = consoleModules.find((item) => item.id === moduleId);
  const { user } = useAuthContext();
  const visibleModules = consoleModules.map((item) => ({
    ...item,
    sections: item.sections.filter((section) => {
      if (section.id === 'operations') return user?.role === SystemRoles.ADMIN;
      if (section.id === 'users' || section.id === 'permissions')
        return user?.role === SystemRoles.ADMIN && user.isSuperAdmin === true;
      return true;
    }),
  }));
  const sections = visibleModules.find((item) => item.id === moduleId)?.sections;
  const selected = sections?.find((item) => item.id === (sectionId ?? sections[0]?.id));
  const loading = startup.isLoading || endpoints.isLoading;

  useEffect(() => {
    heading.current?.focus();
  }, [moduleId, sectionId]);

  if (moduleId === 'configuration' && sectionId === 'schedules') {
    return <Navigate to="/ai/configuration/pipelines" replace />;
  }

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
  } else if (module.id === 'prompts') {
    content = links.some((item) => item.id === 'prompts' && !item.disabled) ? (
      <Prompts />
    ) : (
      unavailable
    );
  } else if (module.id === 'configuration' && selected.id === 'parameters') {
    content = <Parameters />;
  } else if (selected.panel) {
    const panel = links.find((item) => item.id === selected.panel && !item.disabled);
    const Panel = panel?.Component;
    content = Panel ? <Panel /> : unavailable;
  } else if (module.id === 'configuration') {
    if (selected.id === 'models') {
      content = <Models />;
    }
    if (selected.id === 'pipelines') {
      content = canUseAgents ? <Pipelines /> : unavailable;
    }
    if (selected.id === 'services') {
      content = canUseAgents ? <Services key={user?.id} /> : unavailable;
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
      content = canUseAgents ? (
        <AgentTest
          serviceCreation={canCreateAgents && startup.data?.interface?.apiServices === true}
        />
      ) : (
        unavailable
      );
    }
    if (selected.id === 'results') content = <Results />;
  }

  const related: Record<string, { to: string; label: TranslationKeys }> = {
    configuration: { to: '/ai/testing/playground', label: 'com_workspace_open_testing' },
    prompts: { to: '/ai/testing/playground', label: 'com_workspace_open_testing' },
    datasets: { to: '/ai/configuration/agents', label: 'com_ai_agents' },
    access: { to: '/ai/configuration/services', label: 'com_ai_services' },
    testing: { to: '/ai/configuration/models', label: 'com_ai_models' },
  };
  const next = related[moduleId ?? ''];

  const panel = (
    <div
      className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto p-4 md:p-6"
      data-workspace-content
    >
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col">
        <Suspense fallback={<Loading />}>{content}</Suspense>
      </div>
    </div>
  );
  return (
    <main className="bg-surface-primary text-text-primary flex h-full min-h-0 w-full min-w-0 flex-col">
      <header className="border-border-light shrink-0 border-b px-4 py-4 md:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {isSmallScreen && <OpenSidebar />}
            <h1 ref={heading} tabIndex={-1} className="text-xl font-semibold focus:outline-hidden">
              {localize(module?.title ?? 'com_nav_control_panel')}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            {next && (
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                <Link to={next.to}>
                  <span className="flex items-center gap-2">
                    {localize(next.label)}
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </span>
                </Link>
              </Button>
            )}
            <Find modules={visibleModules} />
          </div>
        </div>
      </header>
      {module && sections && isSmallScreen && sections.length > 1 && (
        <Navigation module={module} sections={sections} selected={selected?.id} compact />
      )}
      <div className="flex min-h-0 flex-1">
        {module && sections && !isSmallScreen && sections.length > 1 && (
          <aside className="border-border-light bg-surface-secondary w-48 shrink-0 overflow-y-auto border-e">
            <Navigation
              module={module}
              sections={sections}
              selected={selected?.id}
              compact={false}
            />
          </aside>
        )}
        {module?.id === 'testing' ? (
          panel
        ) : (
          <ChatFormProvider {...form}>
            <ChatProvider index={0}>
              <ActivePanelProvider>{panel}</ActivePanelProvider>
            </ChatProvider>
          </ChatFormProvider>
        )}
      </div>
    </main>
  );
}
