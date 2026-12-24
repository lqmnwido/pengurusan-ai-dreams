import { useMemo, useRef } from 'react';
import { isAxiosError } from 'axios';
import { atom, useAtom } from 'jotai';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Input, Label, Spinner, Dropdown } from '@librechat/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apiBaseUrl,
  QueryKeys,
  MutationKeys,
  Permissions,
  PermissionTypes,
  PermissionBits,
  apiServiceDraftSchema,
  dataService,
  getApiServicePath,
} from 'librechat-data-provider';
import type { ApiService, ApiServiceDraft, ApiServiceWrite } from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks';
import { useGetRole, useListAgentsQuery } from '~/data-provider';
import { useAuthContext, useLocalize } from '~/hooks';
import ContractEditor from './services/Contract';
import Heading from './workspace/Heading';
import Confirm from './library/Confirm';
import Copy from './workspace/Copy';

function endpoint(slug: string) {
  return new URL(apiBaseUrl() + getApiServicePath(slug), window.location.origin).href;
}
const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
function RequestExample({ target }: { target: ApiServiceDraft }) {
  const localize = useLocalize();
  const url = endpoint(target.slug);
  const auth = '-H "Authorization: Bearer $AGENT_API_KEY"';
  const input = target.contract?.input;
  let command: string;
  if (input && target.method === 'GET') {
    const query = Object.entries(input)
      .map(([key, value]) => `--data-urlencode ${quote(key + '=' + String(value))}`)
      .join(' ');
    command = `curl --get ${quote(url)} ${auth} ${query}`;
  } else if (input) {
    command = `curl ${quote(url)} ${auth} -H 'Content-Type: application/json' --data ${quote(JSON.stringify(input))}`;
  } else if (target.method === 'GET') {
    command = `curl --get '${url}' ${auth} --data-urlencode 'input=Hello'`;
  } else {
    command = `curl '${url}' ${auth} -H 'Content-Type: application/json' --data '{"messages":[{"role":"user","content":"Hello"}]}'`;
  }
  return (
    <details className="border-border-light rounded-lg border p-3 text-sm">
      <summary className="cursor-pointer font-medium">{localize('com_ai_service_example')}</summary>
      <p className="text-text-secondary my-3">{localize('com_ai_service_auth')}</p>
      <pre className="bg-surface-secondary overflow-x-auto rounded-md p-3 text-xs break-all whitespace-pre-wrap">
        <code>{command}</code>
      </pre>
      <div className="mt-2 flex items-center justify-between">
        <Button asChild size="sm" variant="ghost">
          <Link to="/ai/access/credentials">{localize('com_ai_credentials')}</Link>
        </Button>
        <Copy text={command} />
      </div>
      {target.contract && (
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          {(['input', 'output'] as const).map((field) => (
            <div key={field} className="min-w-0 space-y-2">
              <p className="font-medium">
                {localize(
                  field === 'input' ? 'com_ai_service_input_json' : 'com_ai_service_output_json',
                )}
              </p>
              <pre className="bg-surface-secondary overflow-x-auto rounded-md p-3 text-xs">
                <code>{JSON.stringify(target.contract?.[field], null, 2)}</code>
              </pre>
              <Copy text={JSON.stringify(target.contract?.[field], null, 2)} />
            </div>
          ))}
        </div>
      )}
    </details>
  );
}
const emptyDraft: ApiServiceDraft = { name: '', agentId: '', method: 'POST', slug: '' };
const requestHelp = {
  json: { GET: 'com_ai_service_json_get_help', POST: 'com_ai_service_json_post_help' },
  chat: { GET: 'com_ai_service_get_help', POST: 'com_ai_service_post_help' },
} as const;
type ServiceFilter = 'all' | 'published' | 'draft' | 'changed';
function hasChanges(service: ApiService): boolean {
  const { draft, published } = service;
  return (
    !!published &&
    (draft.name !== published.name ||
      draft.agentId !== published.agentId ||
      draft.method !== published.method ||
      draft.slug !== published.slug ||
      JSON.stringify(draft.contract ?? null) !== JSON.stringify(published.contract ?? null))
  );
}
function errorKey(error: unknown): TranslationKeys {
  if (isAxiosError<{ code?: string }>(error)) {
    if (error.response?.data?.code === 'API_SERVICE_DISABLED') return 'com_ai_service_disabled';
    if (error.response?.status === 409) return 'com_ai_service_conflict';
    if (error.response?.status === 403) return 'com_ai_service_forbidden';
  }
  return 'com_ai_service_error';
}
export default function Services() {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const role = useGetRole(user?.role ?? '', { enabled: !!user?.role });
  const canCreate =
    !role.isLoading &&
    !role.isError &&
    role.data?.permissions?.[PermissionTypes.AGENTS]?.[Permissions.USE] === true &&
    role.data?.permissions?.[PermissionTypes.AGENTS]?.[Permissions.CREATE] === true;
  const client = useQueryClient();
  const agents = useListAgentsQuery(
    { requiredPermission: PermissionBits.VIEW },
    { enabled: canCreate },
  );
  const services = useQuery([QueryKeys.apiServices, user?.id], dataService.getApiServices, {
    enabled: !!user?.id && canCreate,
    retry: false,
  });
  const [params, setParams] = useSearchParams();
  const seed = useRef((params.get('agent') ?? '').slice(0, 200));
  const state = useMemo(
    () =>
      atom<{
        selected: ApiService | null;
        draft: ApiServiceDraft;
        invalid: boolean;
        notice: TranslationKeys | null;
        error: TranslationKeys | null;
        creating: boolean;
        removing: ApiService | null;
        search: string;
        filter: ServiceFilter;
        contractInvalid: boolean;
      }>({
        selected: null,
        draft: { ...emptyDraft, agentId: seed.current },
        invalid: false,
        notice: null,
        error: null,
        creating: !!seed.current,
        removing: null,
        search: '',
        filter: 'all',
        contractInvalid: false,
      }),
    [],
  );
  const [
    {
      contractInvalid,
      filter,
      search,
      removing,
      selected,
      draft,
      invalid,
      notice,
      error,
      creating,
    },
    setState,
  ] = useAtom(state);
  const setSelected = (selected: ApiService | null) =>
    setState((current) => ({ ...current, selected, contractInvalid: false }));
  const setDraft = (draft: ApiServiceDraft) =>
    setState((current) => ({ ...current, draft, invalid: false, error: null, notice: null }));
  const setInvalid = (invalid: boolean) => setState((current) => ({ ...current, invalid }));
  const setNotice = (notice: TranslationKeys | null) =>
    setState((current) => ({ ...current, notice }));
  const setError = (error: TranslationKeys | null) =>
    setState((current) => ({ ...current, error }));
  const refresh = () => client.invalidateQueries([QueryKeys.apiServices, user?.id]);
  const save = useMutation(
    [MutationKeys.apiServiceSave],
    ({ id, body }: { id: string; body: ApiServiceWrite }) => dataService.saveApiService(id, body),
    {
      onSuccess: async () => {
        setSelected(null);
        setDraft(emptyDraft);
        setInvalid(false);
        setError(null);
        setNotice('com_ai_service_saved');
        setState((current) => ({ ...current, creating: false, search: '', filter: 'all' }));
        const next = new URLSearchParams(params);
        next.delete('agent');
        setParams(next, { replace: true });
        await refresh();
      },
      onError: (failure) => {
        setNotice(null);
        setError(errorKey(failure));
        void refresh();
      },
    },
  );
  const publish = useMutation(
    [MutationKeys.apiServicePublish],
    ({ service, active }: { service: ApiService; active: boolean }) =>
      dataService.publishApiService(service.id, service.revision, active),
    {
      onSuccess: async (_value, { active }) => {
        setError(null);
        setNotice(active ? 'com_ai_service_published_notice' : 'com_ai_service_unpublished_notice');
        await refresh();
      },
      onError: (failure) => {
        setNotice(null);
        setError(errorKey(failure));
        void refresh();
      },
    },
  );
  const remove = useMutation(
    [MutationKeys.apiServiceDelete],
    (service: ApiService) => dataService.deleteApiService(service.id, service.revision),
    {
      onSuccess: async () => {
        setState((current) => ({
          ...current,
          removing: null,
          notice: 'com_ai_service_deleted',
          error: null,
        }));
        await refresh();
      },
      onError: () => {
        void refresh();
      },
    },
  );
  const busy = save.isLoading || publish.isLoading || remove.isLoading;
  const loading =
    !user?.id ||
    !user.role ||
    role.isLoading ||
    (canCreate && (agents.isLoading || services.isLoading));
  if (role.isError || (canCreate && (services.isError || agents.isError))) {
    const failure =
      (role.isError && role.error) ||
      (services.isError && services.error) ||
      (agents.isError && agents.error);
    return (
      <div role="alert" className="space-y-2">
        <p>{localize(errorKey(failure))}</p>
        <Button
          variant="outline"
          onClick={() => {
            if (role.isError) void role.refetch();
            if (agents.isError) void agents.refetch();
            if (services.isError) void services.refetch();
          }}
        >
          {localize('com_ui_retry')}
        </Button>
      </div>
    );
  }
  if (loading) {
    return (
      <div role="status" className="flex items-center gap-2">
        <Spinner size={20} />
        <span>{localize('com_ui_loading')}</span>
      </div>
    );
  }
  if (!canCreate) return <p role="status">{localize('com_ai_permission_required')}</p>;
  const names = new Map(agents.data?.data.map((agent) => [agent.id, agent.name || agent.id]));
  const term = search.trim().toLocaleLowerCase();
  const rows =
    services.data?.filter(
      (service) =>
        (filter === 'all' ||
          (filter === 'published' && !!service.published) ||
          (filter === 'draft' && !service.published) ||
          (filter === 'changed' && hasChanges(service))) &&
        (!term ||
          [service.draft, service.published].some(
            (target) =>
              target &&
              [
                target.name,
                target.method,
                target.slug,
                names.get(target.agentId) ?? target.agentId,
              ].some((value) => value.toLocaleLowerCase().includes(term)),
          )),
    ) ?? [];
  const editing = creating || !!selected;
  const missingAgent = !!draft.agentId && !names.has(draft.agentId);
  return (
    <section className="w-full space-y-5" aria-label={localize('com_ai_services')}>
      <Heading
        title={localize('com_ai_services')}
        description={localize('com_ai_service_description')}
        count={services.data?.length}
      >
        <Button variant="outline" asChild>
          <Link to="/ai/access/credentials">{localize('com_ai_credentials')}</Link>
        </Button>
        {!!services.data?.length && !editing && (
          <Button
            disabled={busy}
            onClick={() => {
              setNotice(null);
              setSelected(null);
              setDraft(emptyDraft);
              setInvalid(false);
              setError(null);
              setState((current) => ({ ...current, creating: true }));
            }}
          >
            {localize('com_ai_service_new')}
          </Button>
        )}
      </Heading>
      {notice && <p role="status">{localize(notice)}</p>}
      {error && (
        <p role="alert" className="text-text-destructive">
          {localize(error)}
        </p>
      )}
      {(creating || selected || !services.data?.length) && (
        <form
          className="border-border-light space-y-4 rounded-lg border p-4"
          aria-label={localize('com_ai_service_draft')}
          onSubmit={(event) => {
            event.preventDefault();
            const parsed = apiServiceDraftSchema.safeParse(draft);
            if (!parsed.success || missingAgent || busy || contractInvalid) {
              setInvalid(true);
              return;
            }
            setError(null);
            setNotice(null);
            save.mutate({
              id: selected?.id ?? crypto.randomUUID(),
              body: { revision: selected?.revision ?? 0, draft: parsed.data },
            });
          }}
        >
          <h2 className="font-semibold">
            {localize(selected ? 'com_ai_service_edit' : 'com_ai_service_new')}
          </h2>
          {selected?.published && (
            <div className="bg-surface-secondary space-y-1 rounded-lg p-3 text-sm" role="status">
              <p>{localize('com_ai_service_edit_live')}</p>
              <code className="block break-all">
                {selected.published.method} {endpoint(selected.published.slug)}
              </code>
            </div>
          )}
          <fieldset
            disabled={busy || agents.isLoading || agents.isError}
            className="grid gap-4 md:grid-cols-2"
          >
            <div className="space-y-2">
              <Label htmlFor="service-name">{localize('com_ai_service_name')}</Label>
              <Input
                id="service-name"
                required
                maxLength={100}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label id="service-agent-label">{localize('com_ai_agents')}</Label>
              <Dropdown
                variant="field"
                searchable
                sameWidth
                aria-labelledby="service-agent-label"
                ariaLabel={localize('com_ai_agents')}
                placeholder={localize('com_ai_service_choose_agent')}
                searchPlaceholder={localize('com_workspace_search_agents')}
                searchEmptyText={localize('com_workspace_no_options')}
                value={draft.agentId}
                options={[
                  { value: '', label: localize('com_ai_service_choose_agent') },
                  ...(agents.data?.data ?? []).map((agent) => ({
                    value: agent.id,
                    label: agent.name || agent.id,
                  })),
                ]}
                onChange={(agentId) => setDraft({ ...draft, agentId })}
              />
              {missingAgent && (
                <p role="alert" className="text-text-destructive text-sm">
                  {localize('com_ai_service_missing_agent')}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label id="service-method-label">{localize('com_ai_service_method')}</Label>
              <Dropdown
                variant="field"
                aria-labelledby="service-method-label"
                ariaLabel={localize('com_ai_service_method')}
                value={draft.method}
                options={['GET', 'POST']}
                onChange={(method) =>
                  setDraft({ ...draft, method: method === 'GET' ? 'GET' : 'POST' })
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="service-slug">{localize('com_ai_service_slug')}</Label>
              <Input
                id="service-slug"
                required
                pattern={String.raw`[a-z][a-z0-9\-]{0,63}`}
                maxLength={64}
                spellCheck={false}
                value={draft.slug}
                onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
              />
              <p className="text-text-secondary text-xs">{localize('com_ai_service_slug_help')}</p>
            </div>
          </fieldset>
          <fieldset disabled={busy}>
            <ContractEditor
              key={selected?.id ?? 'new'}
              value={draft.contract}
              change={(contract) => {
                setDraft({ ...draft, contract });
              }}
              validity={(valid) => setState((current) => ({ ...current, contractInvalid: !valid }))}
            />
          </fieldset>
          <code className="bg-surface-secondary block overflow-x-auto rounded-md p-3 text-sm">
            {draft.method} {endpoint(draft.slug)}
          </code>
          <p className="text-text-secondary text-sm">
            {localize(requestHelp[draft.contract ? 'json' : 'chat'][draft.method])}
          </p>
          {invalid && (
            <p role="alert" className="text-text-destructive text-sm">
              {localize('com_ai_service_invalid')}
            </p>
          )}
          <div className="flex justify-end gap-2">
            {(selected || (creating && !!services.data?.length)) && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setSelected(null);
                  setDraft(emptyDraft);
                  setInvalid(false);
                  setError(null);
                  setState((current) => ({ ...current, creating: false, search: '' }));
                  const next = new URLSearchParams(params);
                  next.delete('agent');
                  setParams(next, { replace: true });
                }}
              >
                {localize('com_ui_cancel')}
              </Button>
            )}
            <Button
              type="submit"
              disabled={busy || contractInvalid || missingAgent || !agents.data?.data.length}
            >
              {localize(save.isLoading ? 'com_ui_saving' : 'com_ai_service_save_draft')}
            </Button>
          </div>
        </form>
      )}
      {!agents.isLoading && !agents.isError && !agents.data?.data.length && (
        <div className="border-border-light flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
          <p role="status">{localize('com_ai_services_empty')}</p>
          <Button asChild variant="outline">
            <Link to="/ai/configuration/agents">{localize('com_ai_service_create_agent')}</Link>
          </Button>
        </div>
      )}
      {!services.isLoading && !services.isError && !services.data?.length && (
        <p role="status">{localize('com_ai_service_empty')}</p>
      )}
      {!!services.data?.length && !editing && (
        <>
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="min-w-0 flex-1">
              <Input
                type="search"
                aria-label={localize('com_ai_service_search')}
                placeholder={localize('com_ai_service_search')}
                value={search}
                onChange={(event) =>
                  setState((current) => ({ ...current, search: event.target.value }))
                }
              />
            </div>
            <div className="w-full shrink-0 sm:w-48">
              <Dropdown
                variant="field"
                ariaLabel={localize('com_ai_service_filter')}
                value={filter}
                options={[
                  { value: 'all', label: localize('com_ai_service_filter_all') },
                  { value: 'published', label: localize('com_ai_service_filter_published') },
                  { value: 'draft', label: localize('com_ai_service_filter_draft') },
                  { value: 'changed', label: localize('com_ai_service_filter_changed') },
                ]}
                onChange={(value) => {
                  if (
                    value === 'all' ||
                    value === 'published' ||
                    value === 'draft' ||
                    value === 'changed'
                  ) {
                    setState((current) => ({ ...current, filter: value }));
                  }
                }}
              />
            </div>
          </div>
          {!rows.length && <p role="status">{localize('com_workspace_no_options')}</p>}
          <ul className="grid gap-4 xl:grid-cols-2">
            {rows.map((service) => {
              const { draft, published } = service;
              const target = published ?? draft;
              const changed = hasChanges(service);
              const available = names.has(draft.agentId);
              return (
                <li
                  key={service.id}
                  className="border-border-light flex min-w-0 flex-col gap-4 rounded-xl border p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-semibold break-words">{target.name}</h3>
                      <p className="text-text-secondary text-sm break-words">
                        {names.get(target.agentId) ?? target.agentId}
                      </p>
                    </div>
                    <span className="bg-surface-secondary shrink-0 rounded-md px-2 py-1 text-xs font-medium">
                      {localize(published ? 'com_ai_service_published' : 'com_ai_service_draft')}
                    </span>
                  </div>
                  <div className="bg-surface-secondary flex items-center gap-2 rounded-lg p-2">
                    <span className="text-xs font-semibold">{target.method}</span>
                    <code className="min-w-0 flex-1 text-xs break-all">
                      {endpoint(target.slug)}
                    </code>
                    <Copy text={endpoint(target.slug)} />
                  </div>
                  {changed && (
                    <div className="border-border-light space-y-1 rounded-lg border p-3 text-sm">
                      <p className="font-medium">{localize('com_ai_service_pending')}</p>
                      <p className="text-text-secondary break-words">
                        {draft.name} · {names.get(draft.agentId) ?? draft.agentId}
                      </p>
                      <code className="block text-xs break-all">
                        {draft.method} {endpoint(draft.slug)}
                      </code>
                    </div>
                  )}
                  {!available && (
                    <p className="text-text-destructive text-sm">
                      {localize('com_ai_service_missing_agent')}
                    </p>
                  )}
                  {published && <RequestExample target={published} />}
                  <div className="border-border-light mt-auto flex flex-wrap items-center justify-end gap-2 border-t pt-3">
                    {names.has(target.agentId) && (
                      <Button variant="ghost" size="sm" asChild>
                        <Link
                          to={`/ai/testing/agents?${new URLSearchParams({ agent: target.agentId })}`}
                        >
                          {localize('com_workspace_test_agent')}
                        </Link>
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        setState((current) => ({
                          ...current,
                          selected: service,
                          draft: { ...draft },
                          invalid: false,
                          notice: null,
                          error: null,
                        }));
                      }}
                    >
                      {localize('com_ai_service_edit')}
                    </Button>
                    {published ? (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => publish.mutate({ service, active: false })}
                      >
                        {localize('com_ai_service_unpublish')}
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          remove.reset();
                          setState((current) => ({
                            ...current,
                            removing: service,
                            notice: null,
                            error: null,
                          }));
                        }}
                      >
                        {localize('com_ui_delete')}
                      </Button>
                    )}
                    {(!published || changed) && (
                      <Button
                        size="sm"
                        disabled={busy || !available}
                        onClick={() => publish.mutate({ service, active: true })}
                      >
                        {localize('com_ai_service_publish')}
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {removing && (
        <Confirm
          title={localize('com_ai_service_delete')}
          description={localize('com_ai_service_delete_help')}
          subject={removing.draft.name}
          pending={remove.isLoading}
          error={remove.isError ? localize(errorKey(remove.error)) : undefined}
          close={() => setState((current) => ({ ...current, removing: null }))}
          confirm={() => remove.mutate(removing)}
        />
      )}
    </section>
  );
}
