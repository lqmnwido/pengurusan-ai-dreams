import { useMemo } from 'react';
import { v4 } from 'uuid';
import { atom, useAtom } from 'jotai';
import { Link } from 'react-router-dom';
import { FlaskConical, X } from 'lucide-react';
import { Button, Input, Label, Spinner, EmptyState } from '@librechat/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dataService, MutationKeys, QueryKeys } from 'librechat-data-provider';
import type { PlaygroundResult } from 'librechat-data-provider';
import { useTestTransfer } from './workspace/testing';
import { useAuthContext, useLocalize } from '~/hooks';
import Heading from './workspace/Heading';
import Confirm from './library/Confirm';
import Copy from './workspace/Copy';

export function SaveResult({ result, prompt }: { result: PlaygroundResult; prompt: string }) {
  const localize = useLocalize();
  const client = useQueryClient();
  const state = useMemo(() => atom({ id: v4(), title: '' }), []);
  const [{ id, title }, setState] = useAtom(state);
  const setTitle = (title: string) => setState((current) => ({ ...current, title }));
  const save = useMutation(
    [MutationKeys.savedTestSave],
    async () => {
      if (!result.configuration) throw new Error('Missing test configuration');
      return dataService.saveTestResult({
        id,
        title: title.trim(),
        prompt,
        output: result.output,
        elapsedMs: result.elapsedMs,
        ...(result.tokens != null ? { tokens: result.tokens } : {}),
        configuration: result.configuration,
      });
    },
    { retry: false, onSuccess: () => client.invalidateQueries([QueryKeys.savedTests]) },
  );
  if (!result.configuration) return null;
  return (
    <form
      className="border-border-light space-y-3 rounded-lg border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (title.trim() && !save.isSuccess && !save.isLoading) save.mutate();
      }}
    >
      <p className="text-text-secondary text-sm">{localize('com_test_save_note')}</p>
      <Label htmlFor="saved-test-title">{localize('com_test_result_title')}</Label>
      <Input
        id="saved-test-title"
        value={title}
        maxLength={200}
        required
        disabled={save.isLoading || save.isSuccess}
        onChange={(event) => setTitle(event.target.value)}
      />
      {save.isError && <p role="alert">{localize('com_test_save_failed')}</p>}
      {save.isSuccess && <p role="status">{localize('com_test_saved')}</p>}
      <Button type="submit" disabled={save.isLoading || save.isSuccess || !title.trim()}>
        {localize(save.isSuccess ? 'com_test_saved' : 'com_test_save')}
      </Button>
    </form>
  );
}

export default function Results() {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const client = useQueryClient();
  const transfer = useTestTransfer();
  const state = useMemo(() => atom({ offset: 0, selected: '', confirm: '' }), []);
  const [{ offset, selected, confirm }, setState] = useAtom(state);
  const patch = (values: Partial<{ offset: number; selected: string; confirm: string }>) =>
    setState((current) => ({ ...current, ...values }));
  const records = useQuery(
    [QueryKeys.savedTests, user?.id, offset],
    () => dataService.listSavedTests(offset),
    { retry: false },
  );
  const detail = useQuery(
    [QueryKeys.savedTest, user?.id, selected],
    () => dataService.getSavedTest(selected),
    { enabled: !!selected, retry: false, cacheTime: 0 },
  );
  const remove = useMutation([MutationKeys.savedTestDelete], dataService.deleteSavedTest, {
    onSuccess: async (_value, id) => {
      patch({ ...(selected === id ? { selected: '' } : {}), confirm: '', offset: 0 });
      client.removeQueries([QueryKeys.savedTest, user?.id, id]);
      await client.invalidateQueries([QueryKeys.savedTests]);
    },
  });
  return (
    <section className="space-y-5" aria-label={localize('com_test_history')}>
      <Heading
        title={localize('com_test_history')}
        description={localize('com_test_history_note')}
        count={records.data?.total}
      >
        <Button variant="outline" asChild>
          <Link to="/ai/testing/playground">{localize('com_workspace_new_test')}</Link>
        </Button>
      </Heading>
      {records.isLoading && (
        <div role="status" className="flex items-center gap-2">
          <Spinner size={20} />
          {localize('com_ui_loading')}
        </div>
      )}
      {records.isError && (
        <div role="alert" className="space-y-2">
          <p>{localize('com_test_history_failed')}</p>
          <Button variant="outline" onClick={() => void records.refetch()}>
            {localize('com_ui_retry')}
          </Button>
        </div>
      )}
      {!records.isLoading && !records.isError && !records.data?.items.length && (
        <EmptyState
          icon={FlaskConical}
          title={localize('com_test_history_empty')}
          action={
            <Button variant="outline" asChild>
              <Link to="/ai/testing/playground">{localize('com_workspace_new_test')}</Link>
            </Button>
          }
        />
      )}
      <div
        className={
          selected ? 'grid items-start gap-5 xl:grid-cols-[22rem_minmax(0,1fr)]' : 'grid gap-5'
        }
      >
        <ul className={selected ? 'space-y-3' : 'grid gap-3 md:grid-cols-2 xl:grid-cols-3'}>
          {records.data?.items.map((record) => (
            <li
              key={record.id}
              className="border-border-light flex min-w-0 flex-col gap-3 rounded-xl border p-4"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <h3 className="font-semibold break-words">{record.title}</h3>
                <p className="text-text-secondary truncate text-sm">
                  {record.configuration.agentName ??
                    record.configuration.agentId ??
                    record.configuration.endpoint}{' '}
                  · {record.configuration.model}
                </p>
              </div>
              <div className="text-text-secondary flex flex-wrap items-center justify-between gap-2 text-xs">
                <time dateTime={record.createdAt}>
                  {new Date(record.createdAt).toLocaleString()}
                </time>
                <span>
                  {localize('com_test_elapsed', { ms: record.elapsedMs })}
                  {record.tokens != null &&
                    ` · ${localize('com_activity_total_tokens')}: ${record.tokens.toLocaleString()}`}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <Button
                  variant={selected === record.id ? 'secondary' : 'outline'}
                  size="sm"
                  aria-pressed={selected === record.id}
                  onClick={() => patch({ selected: record.id })}
                >
                  {localize('com_test_view')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={remove.isLoading}
                  onClick={() => {
                    remove.reset();
                    patch({ confirm: record.id });
                  }}
                >
                  {localize('com_ui_delete')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
        {selected && (
          <section
            aria-label={localize('com_test_view')}
            className="border-border-light min-w-0 space-y-4 rounded-xl border p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="min-w-0 text-lg font-semibold break-words">
                {detail.data?.title ?? localize('com_test_view')}
              </h3>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={localize('com_ui_close')}
                onClick={() => patch({ selected: '' })}
              >
                <X size={16} aria-hidden="true" />
              </Button>
            </div>
            {detail.isLoading && (
              <div role="status" className="flex items-center gap-2">
                <Spinner size={20} />
                {localize('com_ui_loading')}
              </div>
            )}
            {detail.isError && (
              <div role="alert" className="space-y-2">
                <p>{localize('com_test_history_failed')}</p>
                <Button variant="outline" onClick={() => void detail.refetch()}>
                  {localize('com_ui_retry')}
                </Button>
              </div>
            )}
            {detail.data && (
              <>
                <div className="space-y-2">
                  <Button
                    onClick={() => {
                      const value = detail.data!;
                      const target = value.configuration.agentId
                        ? { agentId: value.configuration.agentId }
                        : {
                            endpoint: value.configuration.endpoint,
                            model: value.configuration.model,
                          };
                      transfer(value.prompt, value.title, target);
                    }}
                  >
                    <span className="flex items-center gap-2">
                      <FlaskConical size={16} aria-hidden="true" />
                      {localize('com_workspace_reuse_input')}
                    </span>
                  </Button>
                  <p className="text-text-secondary text-xs">
                    {localize('com_workspace_reuse_help')}
                  </p>
                </div>
                <div className="space-y-2">
                  <h4 className="text-sm font-medium">{localize('com_test_input')}</h4>
                  <p className="bg-surface-secondary rounded-lg p-4 text-sm leading-relaxed break-words whitespace-pre-wrap">
                    {detail.data.prompt}
                  </p>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-medium">{localize('com_test_output')}</h4>
                    <Copy text={detail.data.output} />
                  </div>
                  <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">
                    {detail.data.output}
                  </p>
                </div>
                <div className="border-border-light space-y-2 border-t pt-4">
                  <h4 className="text-sm font-medium">
                    {localize('com_test_configuration_snapshot')}
                  </h4>
                  <p className="text-text-secondary text-sm break-words">
                    {detail.data.configuration.endpoint} · {detail.data.configuration.model}
                  </p>
                  <details>
                    <summary className="text-text-secondary cursor-pointer text-sm">
                      {localize('com_workspace_configuration_details')}
                    </summary>
                    <pre className="mt-2 overflow-auto text-xs">
                      {JSON.stringify(detail.data.configuration, null, 2)}
                    </pre>
                  </details>
                </div>
              </>
            )}
          </section>
        )}
      </div>
      {records.data && records.data.total > records.data.limit && (
        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            disabled={offset === 0}
            onClick={() => patch({ offset: Math.max(0, offset - records.data!.limit) })}
          >
            {localize('com_ui_prev')}
          </Button>
          <Button
            variant="outline"
            disabled={offset + records.data.limit >= records.data.total}
            onClick={() => patch({ offset: offset + records.data!.limit })}
          >
            {localize('com_ui_next')}
          </Button>
        </div>
      )}
      {confirm && (
        <Confirm
          title={localize('com_ui_delete')}
          description={localize('com_test_delete_confirm')}
          subject={records.data?.items.find((record) => record.id === confirm)?.title ?? ''}
          pending={remove.isLoading}
          error={remove.isError ? localize('com_test_history_failed') : undefined}
          close={() => patch({ confirm: '' })}
          confirm={() => remove.mutate(confirm)}
        />
      )}
    </section>
  );
}
