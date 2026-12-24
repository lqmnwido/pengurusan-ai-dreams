import { useMemo } from 'react';
import { atom, useAtom } from 'jotai';
import { ArrowUpRight, Search } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import {
  Button,
  FilterInput,
  OGDialog,
  OGDialogContent,
  OGDialogHeader,
  OGDialogTitle,
  OGDialogDescription,
} from '@librechat/client';
import type { ConsoleModule } from '../modules';
import { useLocalize } from '~/hooks';

export default function Find({ modules }: { modules: ConsoleModule[] }) {
  const localize = useLocalize();
  const location = useLocation();
  const state = useMemo(() => atom({ open: false, search: '' }), []);
  const [ui, setUi] = useAtom(state);
  const term = ui.search.trim().toLocaleLowerCase();
  const matches = modules
    .map((module) => ({
      ...module,
      sections: module.sections
        .flatMap((section) => {
          const base = {
            id: section.id,
            title: section.title,
            to: `/ai/${module.id}/${section.id}`,
          };
          if (module.id !== 'access' || section.id !== 'users') return [base];
          return [
            base,
            { id: 'roles', title: 'com_access_roles' as const, to: `${base.to}?tab=roles` },
            { id: 'groups', title: 'com_access_groups' as const, to: `${base.to}?tab=groups` },
          ];
        })
        .filter((section) =>
          `${localize(module.title)} ${localize(section.title)}`.toLocaleLowerCase().includes(term),
        ),
    }))
    .filter((module) => module.sections.length);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setUi({ open: true, search: '' })}>
        <span className="flex items-center gap-2">
          <Search size={15} aria-hidden="true" />
          <span>{localize('com_workspace_find')}</span>
        </span>
      </Button>
      <OGDialog open={ui.open} onOpenChange={(open) => setUi((current) => ({ ...current, open }))}>
        <OGDialogContent className="max-h-[85dvh] max-w-xl overflow-y-auto">
          <OGDialogHeader>
            <OGDialogTitle>{localize('com_workspace_find')}</OGDialogTitle>
            <OGDialogDescription>{localize('com_workspace_find_help')}</OGDialogDescription>
          </OGDialogHeader>
          <FilterInput
            inputId="workspace-page-search"
            label={localize('com_workspace_search_pages')}
            value={ui.search}
            onChange={(event) => setUi((current) => ({ ...current, search: event.target.value }))}
          />
          <nav aria-label={localize('com_workspace_pages')} className="space-y-4">
            {matches.map((module) => (
              <div key={module.id} className="space-y-1">
                <h3 className="text-text-secondary px-2 text-xs font-semibold">
                  {localize(module.title)}
                </h3>
                <ul className="space-y-1">
                  {module.sections.map((section) => {
                    const to = section.to;
                    return (
                      <li key={section.id}>
                        <Button
                          variant={location.pathname === to ? 'secondary' : 'ghost'}
                          size="sm"
                          asChild
                          className="w-full justify-start"
                        >
                          <Link to={to} onClick={() => setUi({ open: false, search: '' })}>
                            <span className="flex w-full items-center justify-between gap-3">
                              <span>{localize(section.title)}</span>
                              <ArrowUpRight
                                size={14}
                                aria-hidden="true"
                                className="text-text-secondary"
                              />
                            </span>
                          </Link>
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>
          {!matches.length && (
            <p role="status" className="text-text-secondary py-6 text-center text-sm">
              {localize('com_workspace_no_pages')}
            </p>
          )}
        </OGDialogContent>
      </OGDialog>
    </>
  );
}
