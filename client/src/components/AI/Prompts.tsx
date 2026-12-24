import { useMemo } from 'react';
import { atom, useAtom } from 'jotai';
import { Link, useSearchParams } from 'react-router-dom';
import { FileText, FlaskConical, Plus, SquarePen } from 'lucide-react';
import { Button, Dropdown, EmptyState, FilterInput, Spinner } from '@librechat/client';
import {
  PermissionTypes,
  SystemRoles,
  Permissions,
  SystemCategories,
  replaceSpecialVars,
} from 'librechat-data-provider';
import type { TPromptGroup } from 'librechat-data-provider';
import {
  useAuthContext,
  useHasAccess,
  useLocalize,
  usePromptContent,
  useDebounce,
  useCategories,
} from '~/hooks';
import { useGetPromptGroup, usePromptGroupsInfiniteQuery } from '~/data-provider';
import PromptResolvedBody from '~/components/Prompts/display/PromptResolvedBody';
import PromptDetailHeader from '~/components/Prompts/display/PromptDetailHeader';
import CreatePromptDialog from '~/components/Prompts/dialogs/CreatePromptDialog';
import LangfusePromptMeta from '~/components/Prompts/display/LangfusePromptMeta';
import PromptVariables from '~/components/Prompts/display/PromptVariables';
import AutoSendPrompt from '~/components/Prompts/buttons/AutoSendPrompt';
import AdminSettings from '~/components/Prompts/buttons/AdminSettings';
import SharePrompt from '~/components/Prompts/dialogs/SharePrompt';
import { useTestTransfer } from './workspace/testing';
import Heading from './workspace/Heading';

function Preview({ group }: { group: TPromptGroup }) {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const { text, resolved, isLoading, error, refetch } = usePromptContent(group);
  const transfer = useTestTransfer();
  const content = useMemo(() => replaceSpecialVars({ text, user }), [text, user]);
  return (
    <article className="min-w-0 space-y-5">
      <PromptDetailHeader group={group} />
      <div className="flex flex-wrap items-center gap-2">
        <SharePrompt group={group} disabled={false} />
        <Button
          disabled={isLoading || !!error || !content.trim()}
          onClick={() => transfer(content, group.name ?? '')}
        >
          <span className="flex items-center gap-2">
            <FlaskConical size={16} aria-hidden="true" />
            {localize('com_workspace_test_prompt')}
          </span>
        </Button>
        <Button asChild variant="outline">
          <Link to={`/prompts/${encodeURIComponent(group._id ?? '')}`}>
            <span className="flex items-center gap-2">
              <SquarePen size={16} aria-hidden="true" />
              {localize('com_workspace_open_prompt')}
            </span>
          </Link>
        </Button>
      </div>
      <div className="max-h-[55dvh] overflow-y-auto">
        <PromptResolvedBody
          mainText={content}
          isLoading={isLoading}
          error={error}
          onRetry={refetch}
        />
      </div>
      {!isLoading && !error && <PromptVariables promptText={content} />}
      {resolved?.source === 'langfuse' && <LangfusePromptMeta resolved={resolved} />}
    </article>
  );
}

export default function Prompts() {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const { categories } = useCategories({});
  const [params, setParams] = useSearchParams();
  const canCreate = useHasAccess({
    permissionType: PermissionTypes.PROMPTS,
    permission: Permissions.CREATE,
  });
  const state = useMemo(() => atom({ create: false, settings: false }), []);
  const [ui, setUi] = useAtom(state);
  const q = params.get('q') ?? '';
  const category = params.get('category') ?? '';
  const query = useDebounce(q, 300);
  const selected = params.get('prompt') ?? '';
  const groups = usePromptGroupsInfiniteQuery({ name: query, category, pageSize: 20 });
  const detail = useGetPromptGroup(selected, { enabled: !!selected });
  const records = groups.data?.pages.flatMap((page) => page.promptGroups) ?? [];
  const navigate = (values: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };
  return (
    <section className="space-y-5" aria-label={localize('com_ai_prompt_library')}>
      <Heading
        title={localize('com_ai_prompt_library')}
        description={localize('com_workspace_prompts_help')}
      >
        {canCreate && (
          <Button onClick={() => setUi((current) => ({ ...current, create: true }))}>
            <span className="flex items-center gap-2">
              <Plus size={16} aria-hidden="true" />
              {localize('com_ui_create_prompt')}
            </span>
          </Button>
        )}
      </Heading>
      <div className="grid items-start gap-6 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <aside aria-label={localize('com_ui_prompt_groups')} className="min-w-0 space-y-4">
          <FilterInput
            inputId="workspace-prompt-search"
            label={localize('com_workspace_search_prompts')}
            value={q}
            onChange={(event) => navigate({ q: event.target.value })}
          />
          <Dropdown
            variant="field"
            searchable
            value={category}
            ariaLabel={localize('com_workspace_prompt_filter')}
            placeholder={localize('com_ui_all_proper')}
            searchPlaceholder={localize('com_workspace_search_categories')}
            searchEmptyText={localize('com_workspace_no_options')}
            options={[
              { value: '', label: localize('com_ui_all_proper') },
              { value: SystemCategories.MY_PROMPTS, label: localize('com_ui_my_prompts') },
              { value: SystemCategories.SHARED_PROMPTS, label: localize('com_ui_shared_prompts') },
              { value: SystemCategories.NO_CATEGORY, label: localize('com_ui_no_category') },
              ...(categories ?? [])
                .filter(
                  (item) =>
                    item.value && !Object.values<string>(SystemCategories).includes(item.value),
                )
                .map((item) => ({ value: item.value, label: item.label })),
            ]}
            onChange={(value) => navigate({ category: value })}
          />
          {groups.isLoading && (
            <div role="status" className="flex items-center gap-2">
              <Spinner size={18} />
              {localize('com_ui_loading')}
            </div>
          )}
          {groups.isError && (
            <div role="alert" className="space-y-2">
              <p>{localize('com_workspace_prompts_error')}</p>
              <Button variant="outline" onClick={() => void groups.refetch()}>
                {localize('com_ui_retry')}
              </Button>
            </div>
          )}
          {!groups.isLoading && !groups.isError && !records.length && (
            <EmptyState
              icon={FileText}
              title={localize('com_ui_no_prompts_title')}
              description={localize('com_workspace_prompt_empty')}
            />
          )}
          <ul className="max-h-[60dvh] space-y-1 overflow-y-auto">
            {records.map((group) => (
              <li key={group._id}>
                <Button
                  variant={selected === group._id ? 'secondary' : 'ghost'}
                  size="tile"
                  className="w-full justify-start"
                  aria-pressed={selected === group._id}
                  onClick={() => navigate({ prompt: group._id ?? '' })}
                >
                  <span className="block w-full min-w-0 space-y-1 text-left">
                    <span className="block truncate font-medium">{group.name}</span>
                    {group.oneliner && (
                      <span className="text-text-secondary line-clamp-2 block text-sm">
                        {group.oneliner}
                      </span>
                    )}
                    {group.category && (
                      <span className="text-text-secondary block text-xs">{group.category}</span>
                    )}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
          {groups.hasNextPage && (
            <Button
              variant="outline"
              disabled={groups.isFetchingNextPage}
              onClick={() => void groups.fetchNextPage()}
            >
              {localize(groups.isFetchingNextPage ? 'com_ui_loading' : 'com_ui_load_more')}
            </Button>
          )}
          <details
            className="border-border-light border-t pt-4"
            onToggle={(event) => {
              const settings = event.currentTarget.open;
              setUi((current) => ({ ...current, settings }));
            }}
          >
            <summary className="text-text-secondary cursor-pointer text-sm">
              {localize('com_workspace_prompt_settings')}
            </summary>
            <div className="mt-3 space-y-2">
              {ui.settings && (
                <>
                  <AutoSendPrompt />
                  {user?.role === SystemRoles.ADMIN && <AdminSettings />}
                </>
              )}
            </div>
          </details>
        </aside>
        <div className="border-border-light min-w-0 border-t pt-5 lg:border-s lg:border-t-0 lg:ps-6 lg:pt-0">
          {!selected && (
            <EmptyState
              icon={FileText}
              title={localize('com_workspace_select_prompt')}
              description={localize('com_workspace_select_prompt_help')}
            />
          )}
          {selected && detail.isLoading && (
            <div role="status" className="flex items-center gap-2">
              <Spinner size={18} />
              {localize('com_ui_loading')}
            </div>
          )}
          {selected && detail.isError && (
            <div role="alert" className="space-y-2">
              <p>{localize('com_workspace_prompts_error')}</p>
              <Button variant="outline" onClick={() => void detail.refetch()}>
                {localize('com_ui_retry')}
              </Button>
            </div>
          )}
          {selected && !detail.isError && detail.data && (
            <Preview key={selected} group={detail.data} />
          )}
        </div>
      </div>
      {ui.create && (
        <CreatePromptDialog
          open
          onOpenChange={(open) => setUi((current) => ({ ...current, create: open }))}
        />
      )}
    </section>
  );
}
