import { Link } from 'react-router-dom';
import { Button } from '@librechat/client';
import {
  Bot,
  Box,
  BookOpen,
  Code2,
  Database,
  FlaskConical,
  Gauge,
  GitBranch,
  KeyRound,
  Layers,
  List,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Wrench,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ConsoleModule } from '../modules';
import { useLocalize } from '~/hooks';

const icons: Record<string, LucideIcon> = {
  models: Box,
  agents: Bot,
  tools: Wrench,
  parameters: SlidersHorizontal,
  pipelines: GitBranch,
  skills: BookOpen,
  services: Code2,
  operations: Gauge,
  library: Layers,
  documents: Database,
  sources: List,
  users: ShieldCheck,
  credentials: KeyRound,
  permissions: Settings2,
  playground: FlaskConical,
  results: List,
};

export default function Navigation({
  module,
  sections,
  selected,
  compact,
}: {
  module: ConsoleModule;
  sections: ConsoleModule['sections'];
  selected?: string;
  compact: boolean;
}) {
  const localize = useLocalize();
  return (
    <nav
      aria-label={localize('com_ai_submodules')}
      className={compact ? 'flex gap-1 overflow-x-auto px-4 pb-3' : 'flex flex-col gap-1 p-3'}
    >
      {sections.map((section) => {
        const Icon = icons[section.id] ?? Settings2;
        return (
          <Button
            key={section.id}
            asChild
            variant={selected === section.id ? 'secondary' : 'ghost'}
            size="sm"
            className={compact ? 'shrink-0' : 'w-full justify-start'}
          >
            <Link
              to={`/ai/${module.id}/${section.id}`}
              aria-current={selected === section.id ? 'page' : undefined}
            >
              <span className="flex items-center gap-2.5">
                <Icon size={16} aria-hidden="true" className="shrink-0" />
                <span>{localize(section.title)}</span>
              </span>
            </Link>
          </Button>
        );
      })}
    </nav>
  );
}
