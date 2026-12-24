import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, FilterInput, Spinner } from '@librechat/client';
import { Ban, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  detectModelCapabilities,
  modelCapabilitySchema,
  normalizeEndpointName,
  resolveModelConnection,
} from 'librechat-data-provider';
import type {
  ModelCategory,
  ModelProvider,
  ModelDetection,
  ModelMetadataResult,
} from 'librechat-data-provider';
import type { RefObject } from 'react';
import type { TranslationKeys } from '~/hooks';
import { useModelCatalog } from '~/data-provider/Endpoints/models';
import { categoryLabels } from './categories';
import { getModelTestPath } from './modules';
import Heading from './workspace/Heading';
import useMetadata from './useMetadata';
import { useLocalize } from '~/hooks';

export type ModelControls = {
  providers: ModelProvider[];
  canManage: boolean;
  userId?: string;
  revision: string;
  busy: boolean;
  loading: boolean;
  error: TranslationKeys | null;
  refreshing: boolean;
  addRef: RefObject<HTMLButtonElement>;
  onAdd: (button: HTMLButtonElement) => void;
  onInstall: (provider: ModelProvider, model: string, button: HTMLButtonElement) => void;
  onEdit: (provider: ModelProvider, model: string, button: HTMLButtonElement) => void;
  onDisable: (provider: ModelProvider, model: string, button: HTMLButtonElement) => void;
  onRemove: (provider: ModelProvider, model: string, button: HTMLButtonElement) => void;
  onRefresh: () => void;
};

type Entry = {
  id: string;
  endpoint: string;
  provider?: ModelProvider;
  detection: ModelDetection;
  listed: boolean;
  availability?: ModelMetadataResult['status'];
};
const categories: ModelCategory[] = [...modelCapabilitySchema.options, 'uncategorized'];
const sources: Record<ModelDetection['source'], TranslationKeys> = {
  configured: 'com_ai_detection_configured',
  server: 'com_ai_metadata_reported',
  'model-id': 'com_ai_detection_inferred',
  unknown: 'com_ai_detection_unknown',
};

export default function Catalog({ controls }: { controls?: ModelControls }) {
  const localize = useLocalize();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<ModelCategory | 'all'>('all');
  const catalog = useModelCatalog(undefined, { eager: true });
  const models = useMemo(() => {
    const entries = new Map<string, Entry>();
    for (const provider of controls?.providers ?? []) {
      for (const model of [...provider.models.default, ...(provider.models.disabled ?? [])]) {
        const id = typeof model === 'string' ? model : model.name;
        const endpoint = normalizeEndpointName(provider.name);
        entries.set(JSON.stringify([endpoint, id]), {
          id,
          endpoint,
          provider,
          listed: false,
          detection: detectModelCapabilities(id, provider.modelCapabilities?.[id]),
        });
      }
    }
    for (const [endpoint, ids] of Object.entries(catalog.data)) {
      for (const id of ids) {
        const key = JSON.stringify([normalizeEndpointName(endpoint), id]);
        const configured = entries.get(key);
        entries.set(
          key,
          configured
            ? { ...configured, listed: true, endpoint }
            : {
                id,
                endpoint,
                listed: true,
                provider: controls?.providers.find(
                  (provider) =>
                    normalizeEndpointName(provider.name) === normalizeEndpointName(endpoint),
                ),
                detection: detectModelCapabilities(id),
              },
        );
      }
    }
    return [...entries.values()].filter(
      (entry) => !entry.provider?.models.removed?.includes(entry.id),
    );
  }, [catalog.data, controls?.providers]);
  const requests = (controls?.providers ?? [])
    .map((provider) => ({
      connection: provider.name,
      models: models
        .filter((model) => model.provider?.name === provider.name)
        .map((model) => model.id),
    }))
    .filter((request) => request.models.length);
  const inspections = useMetadata(
    controls?.canManage ? controls.userId : undefined,
    requests,
    controls?.revision,
  );
  const detected = new Map(
    inspections.flatMap((inspection, index) =>
      (inspection.data?.models ?? []).map(
        (result) => [JSON.stringify([requests[index].connection, result.id]), result] as const,
      ),
    ),
  );
  const classified = models.map((model) => {
    const result = detected.get(JSON.stringify([model.provider?.name, model.id]));
    if (result?.status === 'ready')
      return {
        ...model,
        detection: {
          ...detectModelCapabilities('', result.capabilities),
          source: 'server' as const,
        },
      };
    // An absent or failed metadata response must not be presented as server detection.
    if (model.provider)
      return {
        ...model,
        detection: detectModelCapabilities(''),
        availability: result?.status,
      };
    return model;
  });
  const query = search.trim().toLocaleLowerCase();
  const matching = classified.filter((entry) =>
    `${entry.id} ${entry.provider?.name ?? entry.endpoint}`.toLocaleLowerCase().includes(query),
  );
  const groups = categories.map((id) => ({
    id,
    entries: matching.filter((entry) => entry.detection.category === id),
  }));
  const loading =
    controls?.loading ||
    catalog.isLoading ||
    inspections.some((inspection) => inspection.isFetching);

  return (
    <section className="space-y-5" aria-label={localize('com_ai_models')}>
      <Heading
        title={localize('com_ai_models')}
        description={localize(
          controls ? 'com_workspace_models_help' : 'com_workspace_choose_model_help',
        )}
        count={models.length}
      />
      <div className="flex flex-wrap items-center gap-2">
        <FilterInput
          inputId="ai-model-search"
          label={localize('com_ai_search_models')}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          containerClassName="min-w-0 flex-1 sm:max-w-sm"
        />
        <div className="ms-auto flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            aria-label={localize('com_ai_models_refresh')}
            disabled={
              catalog.isFetching ||
              controls?.refreshing ||
              inspections.some((inspection) => inspection.isFetching)
            }
            onClick={() => {
              void catalog.refetch();
              for (const inspection of inspections) void inspection.refetch();
              controls?.onRefresh();
            }}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
          </Button>
          {controls?.canManage && (
            <Button
              ref={controls.addRef}
              size="sm"
              disabled={controls.busy || controls.loading}
              onClick={(event) => controls.onAdd(event.currentTarget)}
            >
              <Plus className="me-1 size-4" aria-hidden="true" />
              {localize('com_ai_add_models')}
            </Button>
          )}
        </div>
      </div>
      {controls?.error && (
        <p role="alert" className="text-sm">
          {localize(controls.error)}
        </p>
      )}
      {catalog.isError && (
        <div role="alert" className="flex items-center gap-3 text-sm">
          <p>{localize('com_ai_models_error')}</p>
          <Button
            variant="outline"
            size="sm"
            disabled={catalog.isFetching}
            onClick={() => void catalog.refetch()}
          >
            {localize('com_ui_retry')}
          </Button>
        </div>
      )}
      {loading && (
        <div role="status" className="flex items-center gap-2">
          <span className="size-5 shrink-0">
            <Spinner size={20} />
          </span>
          <span>{localize('com_ui_loading')}</span>
        </div>
      )}
      <div className="grid gap-5 md:grid-cols-[12rem_minmax(0,1fr)]">
        <nav aria-label={localize('com_ai_categories')} className="hidden space-y-1 md:block">
          <Button
            variant={category === 'all' ? 'secondary' : 'ghost'}
            size="sm"
            className="w-full justify-between"
            aria-pressed={category === 'all'}
            onClick={() => setCategory('all')}
          >
            <span>{localize('com_ai_all_models')}</span>
            <span className="text-text-secondary">{matching.length}</span>
          </Button>
          {groups.map((group) => (
            <Button
              key={group.id}
              variant={category === group.id ? 'secondary' : 'ghost'}
              size="sm"
              className="w-full justify-between"
              aria-pressed={category === group.id}
              onClick={() => setCategory(group.id)}
            >
              <span>{localize(categoryLabels[group.id])}</span>
              <span className="text-text-secondary">{group.entries.length}</span>
            </Button>
          ))}
        </nav>
        <div className="min-w-0 space-y-5">
          <label className="block md:hidden">
            <span className="sr-only">{localize('com_ai_categories')}</span>
            <select
              className="border-border-light bg-surface-primary w-full rounded-md border px-3 py-2 text-sm"
              value={category}
              onChange={(event) => {
                const value = event.target.value;
                if (value === 'all') setCategory('all');
                else if (value === 'uncategorized') setCategory(value);
                else {
                  const parsed = modelCapabilitySchema.safeParse(value);
                  if (parsed.success) setCategory(parsed.data);
                }
              }}
            >
              <option value="all">
                {localize('com_ai_all_models')} ({matching.length})
              </option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {localize(categoryLabels[group.id])} ({group.entries.length})
                </option>
              ))}
            </select>
          </label>
          {groups
            .filter(
              (group) => (category === 'all' || category === group.id) && group.entries.length > 0,
            )
            .map((group) => (
              <section
                key={group.id}
                aria-label={localize(categoryLabels[group.id])}
                className="space-y-2"
              >
                <h2 className="flex items-center gap-2 text-sm font-semibold">
                  {localize(categoryLabels[group.id])}
                  <span className="text-text-secondary font-normal">{group.entries.length}</span>
                </h2>
                <div className="border-border-light overflow-x-auto rounded-lg border">
                  <table className="w-full table-fixed text-start text-sm">
                    <caption className="sr-only">{localize(categoryLabels[group.id])}</caption>
                    <colgroup>
                      <col className="w-3/5 lg:w-auto" />
                      <col className="hidden lg:table-column lg:w-1/4" />
                      <col className="lg:w-80" />
                    </colgroup>
                    <thead className="bg-surface-secondary text-text-secondary">
                      <tr>
                        <th scope="col" className="px-4 py-3 text-start font-medium">
                          {localize('com_ui_model')}
                        </th>
                        <th
                          scope="col"
                          className="hidden px-4 py-3 text-start font-medium lg:table-cell"
                        >
                          {localize('com_ai_connection')}
                        </th>
                        <th scope="col" className="px-3 py-3">
                          <span className="sr-only">{localize('com_ai_provider_actions')}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.entries.map((entry) => (
                        <tr
                          key={JSON.stringify([entry.endpoint, entry.id])}
                          className="border-border-light border-t align-top"
                        >
                          <th scope="row" className="px-4 py-3 text-start font-normal">
                            <code className="block text-xs break-all">{entry.id}</code>
                            {entry.provider?.models.disabled?.includes(entry.id) && (
                              <span className="text-text-secondary text-xs">
                                {localize('com_ai_model_disabled')}
                              </span>
                            )}
                            <span className="text-text-secondary mt-1 block text-xs">
                              {localize(
                                entry.availability === 'not-installed'
                                  ? 'com_ai_model_not_available'
                                  : sources[entry.detection.source],
                              )}
                            </span>
                          </th>
                          <td className="text-text-secondary hidden px-4 py-3 break-words lg:table-cell">
                            {entry.provider?.name ?? entry.endpoint}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex flex-wrap justify-end gap-1 lg:flex-nowrap">
                              {entry.listed &&
                                !entry.provider?.models.disabled?.includes(entry.id) &&
                                (entry.detection.capabilities.includes('text') ||
                                  entry.detection.capabilities.length === 0) && (
                                  <Button asChild variant="outline" size="sm">
                                    <Link to={getModelTestPath(entry.endpoint, entry.id)}>
                                      {localize(
                                        entry.detection.capabilities.includes('text')
                                          ? 'com_ai_test_model'
                                          : 'com_workspace_try_model',
                                      )}
                                    </Link>
                                  </Button>
                                )}
                              {controls?.canManage &&
                                entry.provider &&
                                entry.availability === 'not-installed' &&
                                resolveModelConnection(entry.provider) === 'ollama' && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={
                                      controls.busy ||
                                      inspections.some((inspection) => inspection.isFetching)
                                    }
                                    onClick={(event) => {
                                      if (entry.provider)
                                        controls.onInstall(
                                          entry.provider,
                                          entry.id,
                                          event.currentTarget,
                                        );
                                    }}
                                  >
                                    {localize('com_ai_install_button')}
                                  </Button>
                                )}
                              {controls?.canManage && entry.provider && (
                                <>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    aria-label={localize('com_ai_model_edit')}
                                    disabled={
                                      controls.busy ||
                                      inspections.some((inspection) => inspection.isFetching)
                                    }
                                    onClick={(event) => {
                                      if (entry.provider)
                                        controls.onEdit(
                                          entry.provider,
                                          entry.id,
                                          event.currentTarget,
                                        );
                                    }}
                                  >
                                    <Pencil className="size-4" aria-hidden="true" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    aria-label={localize(
                                      entry.provider.models.disabled?.includes(entry.id)
                                        ? 'com_ai_model_enable'
                                        : 'com_ai_model_disable',
                                    )}
                                    disabled={
                                      controls.busy ||
                                      inspections.some((inspection) => inspection.isFetching)
                                    }
                                    onClick={(event) => {
                                      if (entry.provider)
                                        controls.onDisable(
                                          entry.provider,
                                          entry.id,
                                          event.currentTarget,
                                        );
                                    }}
                                  >
                                    <Ban className="size-4" aria-hidden="true" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    aria-label={localize('com_ai_model_remove')}
                                    disabled={
                                      controls.busy ||
                                      inspections.some((inspection) => inspection.isFetching)
                                    }
                                    onClick={(event) => {
                                      if (entry.provider)
                                        controls.onRemove(
                                          entry.provider,
                                          entry.id,
                                          event.currentTarget,
                                        );
                                    }}
                                  >
                                    <Trash2 className="size-4" aria-hidden="true" />
                                  </Button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          {!loading &&
            !groups.some(
              (group) => (category === 'all' || category === group.id) && group.entries.length,
            ) && (
              <p role="status" className="text-text-secondary py-8 text-sm">
                {localize(models.length ? 'com_ai_models_no_matches' : 'com_ai_models_empty')}
              </p>
            )}
        </div>
      </div>
    </section>
  );
}
