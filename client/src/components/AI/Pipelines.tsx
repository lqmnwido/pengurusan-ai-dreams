import { useMemo, useRef } from 'react';
import { isAxiosError } from 'axios';
import { atom, useAtom } from 'jotai';
import { Button, Spinner } from '@librechat/client';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, GitBranch, Plus, Trash2 } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dataService, QueryKeys, MutationKeys } from 'librechat-data-provider';
import type { Pipeline } from 'librechat-data-provider';
import { useAuthContext, useLocalize } from '~/hooks';
import { stepLabels } from './pipelines/steps';
import Heading from './workspace/Heading';
import Confirm from './library/Confirm';
import Editor from './pipelines/Editor';

interface ViewState {
  offset: number;
  editing?: Pipeline | null;
  removing: Pipeline | null;
  saved: boolean;
  agentId: string;
}

export default function Pipelines() {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const seed = useRef((params.get('agent') ?? '').slice(0, 200));
  const state = useMemo(
    () =>
      atom<ViewState>({
        offset: 0,
        removing: null,
        saved: false,
        editing: seed.current ? null : undefined,
        agentId: seed.current,
      }),
    [],
  );
  const [ui, setUi] = useAtom(state);
  const patch = (values: Partial<typeof ui>) => setUi((current) => ({ ...current, ...values }));
  const page = useQuery(
    [QueryKeys.pipelines, user?.id, ui.offset],
    () => dataService.listPipelines(ui.offset),
    { enabled: !!user?.id },
  );
  const remove = useMutation(
    [MutationKeys.pipelineDelete],
    (record: Pipeline) => dataService.deletePipeline(record.id, record.revision),
    {
      onSuccess: () => {
        patch({ removing: null, offset: 0 });
        void client.invalidateQueries([QueryKeys.pipelines]);
      },
      onError: () => {
        void client.invalidateQueries([QueryKeys.pipelines]);
      },
    },
  );
  const open = (record: Pipeline | null) => patch({ editing: record, saved: false, agentId: '' });
  const code = isAxiosError(page.error) ? page.error.response?.data?.code : undefined;
  const finish = (saved = false) => {
    patch({ editing: undefined, saved, offset: 0, agentId: '' });
    const next = new URLSearchParams(params);
    next.delete('agent');
    setParams(next, { replace: true });
  };
  if (ui.editing !== undefined && page.data && !page.isError)
    return (
      <Editor
        record={ui.editing}
        initialAgentId={ui.agentId}
        maxSteps={page.data?.maxSteps ?? 20}
        maxTools={page.data?.maxTools ?? 200}
        close={() => finish()}
        saved={() => finish(true)}
      />
    );
  return (
    <section className="w-full space-y-5">
      <Heading
        title={localize('com_pipeline_title')}
        description={localize('com_pipeline_description')}
        count={page.data?.total}
      >
        <Button disabled={!page.data || page.isError} onClick={() => open(null)}>
          <span className="flex items-center gap-2">
            <Plus size={16} aria-hidden="true" />
            {localize('com_pipeline_create')}
          </span>
        </Button>
      </Heading>
      <p className="border-border-light bg-surface-secondary text-text-secondary rounded-lg border p-3 text-sm">
        {localize('com_pipeline_draft_note')}
      </p>
      {ui.saved && (
        <p role="status" className="text-sm">
          {localize('com_pipeline_saved')}
        </p>
      )}
      {page.isLoading && (
        <div role="status" className="flex items-center gap-2">
          <Spinner size={20} />
          {localize('com_ui_loading')}
        </div>
      )}
      {page.isError && (
        <div role="alert" className="space-y-3">
          <p>
            {localize(
              code === 'PIPELINE_DISABLED' ? 'com_pipeline_disabled' : 'com_pipeline_load_error',
            )}
          </p>
          <Button variant="outline" onClick={() => void page.refetch()}>
            {localize('com_ui_retry')}
          </Button>
        </div>
      )}
      {!page.isLoading && !page.isError && !page.data?.items.length && (
        <div className="border-border-light space-y-3 rounded-xl border border-dashed p-10 text-center">
          <GitBranch size={28} aria-hidden="true" className="text-text-secondary mx-auto" />
          <h3 className="font-medium">{localize('com_pipeline_empty')}</h3>
          <p className="text-text-secondary text-sm">{localize('com_pipeline_empty_help')}</p>
        </div>
      )}
      {!page.isError && (
        <div className="grid gap-4 lg:grid-cols-2">
          {page.data?.items.map((record) => (
            <article
              key={record.id}
              className="border-border-light flex min-w-0 flex-col rounded-xl border"
            >
              <Button
                variant="card"
                size="tile"
                className="min-w-0 flex-1"
                onClick={() => open(record)}
                aria-label={localize('com_pipeline_open', { name: record.name })}
              >
                <span className="block min-w-0 space-y-3 text-left">
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0 font-semibold break-words">{record.name}</span>
                    <GitBranch
                      size={18}
                      aria-hidden="true"
                      className="text-text-secondary shrink-0"
                    />
                  </span>
                  {record.description && (
                    <span className="text-text-secondary line-clamp-2 block text-sm">
                      {record.description}
                    </span>
                  )}
                  <span className="text-text-secondary flex flex-wrap items-center gap-2 text-sm">
                    {record.steps.map((step, index) => (
                      <span key={step.id} className="inline-flex max-w-full items-center gap-2">
                        {index > 0 && (
                          <ArrowRight size={14} aria-hidden="true" className="shrink-0" />
                        )}
                        <span className="truncate">
                          {step.name || localize(stepLabels[step.kind])}
                          {step.configuration && (
                            <span className="block text-xs">
                              {step.configuration.model?.model} ·{' '}
                              {localize('com_pipeline_tool_count', {
                                count: step.configuration.tools.length,
                              })}
                            </span>
                          )}
                        </span>
                      </span>
                    ))}
                  </span>
                </span>
              </Button>
              <div className="border-border-light flex flex-wrap items-center justify-between gap-2 border-t p-2">
                <div className="flex flex-wrap gap-1">
                  <Button variant="outline" size="sm" asChild>
                    <Link
                      to={`/ai/configuration/agents?${new URLSearchParams({ pipeline: record.id })}`}
                    >
                      {localize('com_pipeline_use_agent')}
                    </Link>
                  </Button>
                  {record.steps
                    .filter((step) => step.kind === 'agent')
                    .map(
                      (step) =>
                        step.kind === 'agent' && (
                          <Button key={step.id} variant="ghost" size="sm" asChild>
                            <Link
                              to={`/ai/testing/agents?${new URLSearchParams({ agent: step.agentId })}`}
                            >
                              {localize('com_workspace_test_step', { name: step.name })}
                            </Link>
                          </Button>
                        ),
                    )}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={localize('com_pipeline_delete_named', { name: record.name })}
                  onClick={() => {
                    remove.reset();
                    patch({ removing: record });
                  }}
                >
                  <span className="flex items-center gap-2">
                    <Trash2 size={14} aria-hidden="true" />
                    {localize('com_ui_delete')}
                  </span>
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
      {page.data && page.data.total > page.data.limit && !page.isError && (
        <nav
          aria-label={localize('com_pipeline_pages')}
          className="flex items-center justify-between gap-3"
        >
          <Button
            variant="outline"
            disabled={ui.offset === 0}
            onClick={() => patch({ offset: Math.max(0, ui.offset - page.data!.limit) })}
          >
            {localize('com_ui_prev')}
          </Button>
          <p className="text-text-secondary text-sm">
            {localize('com_pipeline_page_range', {
              start: ui.offset + 1,
              end: Math.min(ui.offset + page.data.limit, page.data.total),
              total: page.data.total,
            })}
          </p>
          <Button
            variant="outline"
            disabled={ui.offset + page.data.limit >= page.data.total}
            onClick={() => patch({ offset: ui.offset + page.data!.limit })}
          >
            {localize('com_ui_next')}
          </Button>
        </nav>
      )}
      {ui.removing && (
        <Confirm
          title={localize('com_pipeline_delete')}
          description={localize('com_pipeline_delete_help')}
          subject={ui.removing.name}
          pending={remove.isLoading}
          error={remove.isError ? localize('com_pipeline_delete_error') : undefined}
          close={() => patch({ removing: null })}
          confirm={() => remove.mutate(ui.removing!)}
        />
      )}
    </section>
  );
}
