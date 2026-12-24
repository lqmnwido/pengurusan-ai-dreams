import { Database, FlaskConical, NotebookPen, Settings2, ShieldCheck } from 'lucide-react';
import type { TranslationKeys } from '~/hooks';
import type { NavLink } from '~/common';

export type ConsoleModule = {
  id: string;
  title: TranslationKeys;
  description: TranslationKeys;
  icon: NavLink['icon'];
  sections: { id: string; title: TranslationKeys; panel?: string }[];
};

export const consoleModules: ConsoleModule[] = [
  {
    id: 'configuration',
    title: 'com_ai_configuration',
    description: 'com_ai_configuration_description',
    icon: Settings2,
    sections: [
      { id: 'models', title: 'com_ai_models' },
      { id: 'agents', title: 'com_ai_agents', panel: 'agents' },
      { id: 'tools', title: 'com_ai_tools', panel: 'mcp-builder' },
      { id: 'parameters', title: 'com_ai_parameters', panel: 'parameters' },
      { id: 'pipelines', title: 'com_pipeline_title' },
      { id: 'skills', title: 'com_ai_skills', panel: 'skills' },
      { id: 'services', title: 'com_ai_services' },
      { id: 'operations', title: 'com_ai_operations' },
    ],
  },
  {
    id: 'prompts',
    title: 'com_ai_prompts',
    description: 'com_ai_prompts_description',
    icon: NotebookPen,
    sections: [{ id: 'library', title: 'com_ai_prompt_library', panel: 'prompts' }],
  },
  {
    id: 'datasets',
    title: 'com_ai_datasets',
    description: 'com_ai_datasets_description',
    icon: Database,
    sections: [
      { id: 'documents', title: 'com_ai_documents', panel: 'knowledge-base' },
      { id: 'sources', title: 'com_ai_sources' },
    ],
  },
  {
    id: 'access',
    title: 'com_ai_access',
    description: 'com_ai_access_description',
    icon: ShieldCheck,
    sections: [
      { id: 'users', title: 'com_ai_admin_title', panel: 'user-roles' },
      { id: 'credentials', title: 'com_ai_credentials' },
      { id: 'permissions', title: 'com_ai_permissions' },
    ],
  },
  {
    id: 'testing',
    title: 'com_ai_testing',
    description: 'com_ai_testing_description',
    icon: FlaskConical,
    sections: [
      { id: 'playground', title: 'com_ai_playground' },
      { id: 'agents', title: 'com_ai_agents' },
      { id: 'results', title: 'com_test_history' },
    ],
  },
];

const panelModules = new Map(
  consoleModules.flatMap((module) =>
    module.sections.flatMap((section) =>
      section.panel ? [[section.panel, module.id] as const] : [],
    ),
  ),
);

export function getConsoleModule(pathname: string): string | undefined {
  const parts = pathname.split('/');
  if (parts[1] === 'ai' && consoleModules.some((module) => module.id === parts[2])) {
    return parts[2];
  }
  if (parts[1] === 'control') {
    return parts[2] === 'schedules' ? 'configuration' : panelModules.get(parts[2]);
  }
  if (parts[1] === 'prompts') {
    return 'prompts';
  }
  if (parts[1] === 'skills' || parts[1] === 'insights' || parts[1] === 'admin') {
    return 'configuration';
  }
  return undefined;
}

export function getConsoleLinks(links: NavLink[]): NavLink[] {
  return [
    ...links.filter((link) => link.id === 'conversations'),
    ...consoleModules.map((module) => ({
      id: `ai-${module.id}`,
      title: module.title,
      icon: module.icon,
    })),
    ...links.filter((link) => link.id === 'memories' || link.id === 'bookmarks'),
  ];
}

export function getModelTestPath(endpoint: string, model: string): string {
  const params = new URLSearchParams({ endpoint, model });
  return `/ai/testing/playground?${params.toString()}`;
}
