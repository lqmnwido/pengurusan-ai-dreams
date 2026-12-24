import { useMemo } from 'react';
import { useRecoilValue } from 'recoil';
import { useLocation, useNavigate } from 'react-router-dom';
import { useUserKeyQuery } from 'librechat-data-provider/react-query';
import { BarChart3, BookOpen, MessagesSquare, Shield, Users } from 'lucide-react';
import {
  getConfigDefaults,
  getEndpointField,
  PermissionTypes,
  Permissions,
  SystemRoles,
} from 'librechat-data-provider';
import type { TEndpointsConfig } from 'librechat-data-provider';
import type { NavLink } from '~/common';
import { useGetEndpointsQuery, useGetStartupConfig, useInsightsAccessQuery } from '~/data-provider';
import ConversationsSection from '~/components/UnifiedSidebar/ConversationsSection';
import useSideNavLinks from '~/hooks/Nav/useSideNavLinks';
import { useAuthContext, useHasAccess } from '~/hooks';
import { lazyWithRecovery } from '~/lib/assets/lazy';
import { getRoutePanelLinks } from './routePanels';
import store from '~/store';

const UserRoles = lazyWithRecovery(() => import('~/components/AI/Users'));

const KnowledgePanel = lazyWithRecovery(() => import('~/components/Knowledge/Panel'));

const defaultInterface = getConfigDefaults().interface;

export default function useUnifiedSidebarLinks() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuthContext();
  /** Selector instead of the full conversation atom: the links only depend on
   * the endpoint, so parameter edits and other conversation writes stay out. */
  const endpoint = useRecoilValue(store.conversationEndpointByIndex(0)) ?? undefined;
  const { data: startupConfig } = useGetStartupConfig();
  const { data: endpointsConfig = {} as TEndpointsConfig } = useGetEndpointsQuery();

  const interfaceConfig = useMemo(
    () => startupConfig?.interface ?? defaultInterface,
    [startupConfig],
  );
  const canUseFileSearch = useHasAccess({
    permissionType: PermissionTypes.FILE_SEARCH,
    permission: Permissions.USE,
  });
  const showActivity =
    user?.role === SystemRoles.ADMIN && startupConfig?.userActivityEnabled === true;
  const knowledgeBaseEnabled = startupConfig?.knowledgeBaseEnabled === true && canUseFileSearch;
  const insightsFeatureEnabled = startupConfig?.insightsEnabled === true;
  const isInsightsRoute = location.pathname.startsWith('/insights');
  const { data: insightsAccess, isLoading: isInsightsAccessLoading } = useInsightsAccessQuery(
    user?.id,
    {
      enabled: !!user && insightsFeatureEnabled && !isInsightsRoute,
    },
  );

  const endpointType = useMemo(
    () => getEndpointField(endpointsConfig, endpoint, 'type'),
    [endpoint, endpointsConfig],
  );

  const userProvidesKey = useMemo(
    () => !!(endpointsConfig?.[endpoint ?? '']?.userProvide ?? false),
    [endpointsConfig, endpoint],
  );

  const { data: keyExpiry = { expiresAt: undefined } } = useUserKeyQuery(endpoint ?? '');

  const keyProvided = useMemo(
    () => (userProvidesKey ? !!(keyExpiry.expiresAt ?? '') : true),
    [keyExpiry.expiresAt, userProvidesKey],
  );

  const allSideNavLinks = useSideNavLinks({
    keyProvided,
    endpoint,
    endpointType,
    interfaceConfig,
    endpointsConfig,
    includeHidePanel: false,
  });
  const sideNavLinks = useMemo(
    () => getRoutePanelLinks(location.pathname, allSideNavLinks),
    [location.pathname, allSideNavLinks],
  );

  const links = useMemo(() => {
    const conversationLink: NavLink = {
      title: 'com_ui_chat_history',
      label: '',
      icon: MessagesSquare,
      id: 'conversations',
      Component: ConversationsSection,
    };

    const baseLinks = [conversationLink, ...sideNavLinks];
    if (showActivity) {
      baseLinks.push({
        title: 'com_activity_title',
        icon: Shield,
        id: 'admin-activity',
        onClick: () => navigate('/admin/activity'),
      });
    }
    if (user?.role === SystemRoles.ADMIN && user.isSuperAdmin) {
      baseLinks.push({
        title: 'com_ai_admin_title',
        icon: Users,
        id: 'user-roles',
        Component: UserRoles,
      });
    }
    if (knowledgeBaseEnabled) {
      baseLinks.splice(1, 0, {
        title: 'com_ui_knowledge_base',
        icon: BookOpen,
        id: 'knowledge-base',
        Component: KnowledgePanel,
      });
    }

    if (
      !insightsFeatureEnabled ||
      (!isInsightsRoute && !isInsightsAccessLoading && insightsAccess?.access !== true)
    ) {
      return baseLinks;
    }

    const insightsLink: NavLink = {
      title: 'com_insights_navigation',
      label: '',
      icon: BarChart3,
      id: 'insights',
      disabled: !isInsightsRoute && isInsightsAccessLoading,
      onClick: () => {
        if (!location.pathname.startsWith('/insights')) {
          navigate('/insights');
        }
      },
    };
    const mcpIndex = baseLinks.findIndex((link) => link.id === 'mcp-builder');
    baseLinks.splice(mcpIndex >= 0 ? mcpIndex + 1 : baseLinks.length, 0, insightsLink);
    return baseLinks;
  }, [
    insightsAccess?.access,
    insightsFeatureEnabled,
    isInsightsAccessLoading,
    isInsightsRoute,
    showActivity,
    location.pathname,
    knowledgeBaseEnabled,
    navigate,
    sideNavLinks,
    user?.role,
    user?.isSuperAdmin,
  ]);

  return links;
}
