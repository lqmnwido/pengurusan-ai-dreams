import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useFormContext, useWatch } from 'react-hook-form';
import { Button, Dropdown, Label } from '@librechat/client';
import { dataService, QueryKeys } from 'librechat-data-provider';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { Pipeline } from 'librechat-data-provider';
import type { AgentForm } from '~/common';
import { useAuthContext, useLocalize } from '~/hooks';

export default function PipelineSelection({ ready }: { ready: boolean }) {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const [params, setParams] = useSearchParams();
  const { control, setValue } = useFormContext<AgentForm>();
  const pipelineMode = useWatch({ control, name: 'pipelineMode' });
  const selected = useWatch({ control, name: 'pipelineId' }) ?? '';
  const requested = params.get('pipeline') ?? '';
  const catalog = useInfiniteQuery(
    [QueryKeys.pipelines, user?.id, 'selector'],
    ({ pageParam = 0 }) => dataService.listPipelines(pageParam),
    {
      enabled: !!user?.id && ready && (!!pipelineMode || !!requested),
      getNextPageParam: (page) =>
        page.offset + page.limit < page.total ? page.offset + page.limit : undefined,
      retry: false,
    },
  );
  const choices = catalog.data?.pages.flatMap((page) => page.items) ?? [];
  const lookup = requested || selected;
  const fallback = useQuery(
    [QueryKeys.pipeline, user?.id, lookup],
    () => dataService.getPipeline(lookup),
    {
      enabled: !!user?.id && ready && !!lookup && !choices.some((item) => item.id === lookup),
      retry: false,
    },
  );
  const known =
    fallback.data && !choices.some((item) => item.id === fallback.data?.id)
      ? [...choices, fallback.data]
      : choices;
  const choose = (record?: Pipeline) => {
    setValue('pipelineId', record?.id ?? '', { shouldDirty: true });
    setValue(
      'pipelineEntry',
      record?.steps.find((step) => step.configuration?.model)?.configuration?.model ?? null,
    );
  };
  useEffect(() => {
    const record = known.find((item) => item.id === requested);
    if (!ready || !requested || !record) return;
    setValue('pipelineMode', true);
    choose(record);
    const next = new URLSearchParams(params);
    next.delete('pipeline');
    setParams(next, { replace: true });
  });
  const active = known.find((item) => item.id === selected);
  const missing = selected && !active;
  return (
    <section className="border-border-light bg-surface-secondary mb-5 space-y-3 rounded-xl border p-4">
      <fieldset disabled={!ready} className="space-y-2">
        <legend className="text-sm font-medium">{localize('com_pipeline_mode')}</legend>
        <div className="grid grid-cols-2 gap-2">
          {[false, true].map((mode) => (
            <Label key={String(mode)} variant="option">
              <span className="border-border-light flex cursor-pointer items-center gap-2 rounded-lg border p-3">
                <input
                  type="radio"
                  name="agent-mode"
                  checked={!!pipelineMode === mode}
                  onChange={() => {
                    setValue('pipelineMode', mode, { shouldDirty: true });
                    choose();
                  }}
                />
                {localize(mode ? 'com_pipeline_title' : 'com_pipeline_direct')}
              </span>
            </Label>
          ))}
        </div>
      </fieldset>
      {pipelineMode && (
        <>
          <div className="flex items-center justify-between gap-2">
            <Label id="agent-pipeline-label">{localize('com_pipeline_title')}</Label>
            <Button asChild variant="ghost" size="sm">
              <Link to="/ai/configuration/pipelines">{localize('com_pipeline_manage')}</Link>
            </Button>
          </div>
          <Dropdown
            variant="field"
            searchable
            sameWidth
            aria-labelledby="agent-pipeline-label"
            value={selected}
            disabled={!ready || catalog.isLoading || catalog.isError}
            placeholder={localize('com_pipeline_choose')}
            searchPlaceholder={localize('com_pipeline_search')}
            searchEmptyText={localize('com_workspace_no_options')}
            options={[
              { value: '', label: localize('com_pipeline_choose') },
              ...known.map((item) => ({ value: item.id, label: item.name })),
              ...(missing
                ? [{ value: selected, label: localize('com_pipeline_selection_unavailable') }]
                : []),
            ]}
            onChange={(id) => {
              const record = known.find((item) => item.id === id);
              choose(record);
            }}
          />
          {active && !active.steps.some((step) => step.configuration?.model) && (
            <p role="alert">{localize('com_pipeline_requires_model')}</p>
          )}
          {pipelineMode && catalog.isLoading && <p role="status">{localize('com_ui_loading')}</p>}
          {!catalog.isLoading && !catalog.isError && !known.length && (
            <p role="status">{localize('com_pipeline_empty')}</p>
          )}
          {active && (
            <div className="space-y-1 text-sm break-words">
              {active.description && <p>{active.description}</p>}
              <ol className="list-inside list-decimal space-y-2">
                {active.steps.map((step) => (
                  <li key={step.id}>
                    {step.name}
                    {step.description && (
                      <p className="text-text-secondary text-xs">{step.description}</p>
                    )}
                    <span className="text-text-secondary block text-xs">
                      {step.configuration?.model
                        ? `${step.configuration.model.provider} / ${step.configuration.model.model}`
                        : localize('com_pipeline_no_model')}{' '}
                      ·{' '}
                      {localize('com_pipeline_tool_count', {
                        count: step.configuration?.tools.length ?? 0,
                      })}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          )}
          <p className="text-text-secondary text-xs leading-relaxed">
            {localize('com_pipeline_agent_help')}
          </p>
          {catalog.isError && (
            <div role="alert" className="space-y-2 text-sm">
              <p>{localize('com_pipeline_load_error')}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void catalog.refetch()}
              >
                {localize('com_ui_retry')}
              </Button>
            </div>
          )}
          {catalog.hasNextPage && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={catalog.isFetchingNextPage}
              onClick={() => void catalog.fetchNextPage()}
            >
              {localize('com_ui_load_more')}
            </Button>
          )}
        </>
      )}
      {requested && fallback.isError && (
        <p role="alert" className="text-sm">
          {localize('com_pipeline_selection_unavailable')}
        </p>
      )}
    </section>
  );
}
