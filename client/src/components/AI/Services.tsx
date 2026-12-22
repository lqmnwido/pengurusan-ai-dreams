import { useState } from 'react';
import { isAxiosError } from 'axios';
import { Button, Input, Label, Spinner } from '@librechat/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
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

const emptyDraft: ApiServiceDraft = { name: '', agentId: '', method: 'POST', slug: '' };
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
  const [selected, setSelected] = useState<ApiService | null>(null);
  const [draft, setDraft] = useState<ApiServiceDraft>(emptyDraft);
  const [invalid, setInvalid] = useState(false);
  const [notice, setNotice] = useState<TranslationKeys | null>(null);
  const [error, setError] = useState<TranslationKeys | null>(null);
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
  const busy = save.isLoading || publish.isLoading;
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
  return (
    <section
      className="mx-auto w-full max-w-5xl space-y-5"
      aria-label={localize('com_ai_services')}
    >
      <p className="text-text-secondary text-sm">{localize('com_ai_service_description')}</p>
      {notice && <p role="status">{localize(notice)}</p>}
      {error && (
        <p role="alert" className="text-text-destructive">
          {localize(error)}
        </p>
      )}
      <form
        className="border-border-light space-y-4 rounded-lg border p-4"
        aria-label={localize('com_ai_service_draft')}
        onSubmit={(event) => {
          event.preventDefault();
          const parsed = apiServiceDraftSchema.safeParse(draft);
          if (!parsed.success) {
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
            <Label htmlFor="service-agent">{localize('com_ai_agents')}</Label>
            <select
              id="service-agent"
              required
              className="border-border-light bg-surface-primary text-text-primary w-full rounded-md border px-3 py-2 text-sm"
              value={draft.agentId}
              onChange={(e) => setDraft({ ...draft, agentId: e.target.value })}
            >
              <option value="">{localize('com_ai_service_choose_agent')}</option>
              {agents.data?.data.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name || agent.id}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="service-method">{localize('com_ai_service_method')}</Label>
            <select
              id="service-method"
              className="border-border-light bg-surface-primary text-text-primary w-full rounded-md border px-3 py-2 text-sm"
              value={draft.method}
              onChange={(e) =>
                setDraft({ ...draft, method: e.target.value === 'GET' ? 'GET' : 'POST' })
              }
            >
              <option value="GET">GET</option>
              <option value="POST">POST</option>
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="service-slug">{localize('com_ai_service_slug')}</Label>
            <Input
              id="service-slug"
              required
              pattern="[a-z][a-z0-9-]{0,63}"
              maxLength={64}
              spellCheck={false}
              value={draft.slug}
              onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
            />
            <p className="text-text-secondary text-xs">{localize('com_ai_service_slug_help')}</p>
          </div>
        </fieldset>
        <code className="bg-surface-secondary block overflow-x-auto rounded-md p-3 text-sm">
          {draft.method} {getApiServicePath(draft.slug)}
        </code>
        <p className="text-text-secondary text-sm">
          {localize(
            draft.method === 'GET' ? 'com_ai_service_get_help' : 'com_ai_service_post_help',
          )}
        </p>
        {invalid && (
          <p role="alert" className="text-text-destructive text-sm">
            {localize('com_ai_service_invalid')}
          </p>
        )}
        <div className="flex justify-end gap-2">
          {selected && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setSelected(null);
                setDraft(emptyDraft);
                setInvalid(false);
                setError(null);
              }}
            >
              {localize('com_ui_cancel')}
            </Button>
          )}
          <Button type="submit" disabled={busy || !agents.data?.data.length}>
            {localize('com_ai_service_save_draft')}
          </Button>
        </div>
      </form>
      {!agents.isLoading && !agents.isError && !agents.data?.data.length && (
        <p role="status">{localize('com_ai_services_empty')}</p>
      )}
      {!services.isLoading && !services.isError && !services.data?.length && (
        <p role="status">{localize('com_ai_service_empty')}</p>
      )}
      <ul className="space-y-3">
        {services.data?.map((service) => {
          const agentName =
            agents.data?.data.find((agent) => agent.id === service.draft.agentId)?.name ??
            service.draft.agentId;
          const changed =
            service.published &&
            JSON.stringify(service.draft) !== JSON.stringify(service.published);
          return (
            <li key={service.id} className="border-border-light space-y-3 rounded-lg border p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="font-semibold">{service.draft.name}</h2>
                <span className="text-text-secondary text-sm">
                  {localize(
                    service.published ? 'com_ai_service_published' : 'com_ai_service_draft',
                  )}
                </span>
              </div>
              <p className="text-text-secondary text-sm">{agentName}</p>
              <code className="block overflow-x-auto text-sm">
                {service.draft.method} {getApiServicePath(service.draft.slug)}
              </code>
              {changed && (
                <div className="text-text-secondary space-y-1 text-sm">
                  <p>{localize('com_ai_service_pending')}</p>
                  <code className="block overflow-x-auto">
                    {service.published?.method} {getApiServicePath(service.published?.slug ?? '')}
                  </code>
                </div>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setSelected(service);
                    setDraft({ ...service.draft });
                    setInvalid(false);
                    setError(null);
                    setNotice(null);
                  }}
                >
                  {localize('com_ai_service_edit')}
                </Button>
                {service.published && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => publish.mutate({ service, active: false })}
                  >
                    {localize('com_ai_service_unpublish')}
                  </Button>
                )}
                <Button disabled={busy} onClick={() => publish.mutate({ service, active: true })}>
                  {localize('com_ai_service_publish')}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
