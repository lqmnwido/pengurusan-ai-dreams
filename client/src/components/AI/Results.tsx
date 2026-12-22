import { useState } from 'react';
import { v4 } from 'uuid';
import { Button, Input, Label, Spinner } from '@librechat/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dataService, MutationKeys, QueryKeys } from 'librechat-data-provider';
import type { PlaygroundResult } from 'librechat-data-provider';
import { useAuthContext, useLocalize } from '~/hooks';

export function SaveResult({ result, prompt }: { result: PlaygroundResult; prompt: string }) {
  const localize = useLocalize();
  const client = useQueryClient();
  const [id] = useState(() => v4());
  const [title, setTitle] = useState('');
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
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState('');
  const [confirm, setConfirm] = useState('');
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
      if (selected === id) setSelected('');
      setConfirm('');
      setOffset(0);
      client.removeQueries([QueryKeys.savedTest, user?.id, id]);
      await client.invalidateQueries([QueryKeys.savedTests]);
    },
  });
  return (
    <section className="space-y-4" aria-label={localize('com_test_history')}>
      <h2 className="text-lg font-semibold">{localize('com_test_history')}</h2>
      <p className="text-text-secondary text-sm">{localize('com_test_history_note')}</p>
      {records.isLoading && (
        <div role="status">
          <Spinner size={20} />
          {localize('com_ui_loading')}
        </div>
      )}
      {records.isError && (
        <div role="alert">
          <p>{localize('com_test_history_failed')}</p>
          <Button variant="outline" onClick={() => void records.refetch()}>
            {localize('com_ui_retry')}
          </Button>
        </div>
      )}
      {!records.isLoading && !records.isError && !records.data?.items.length && (
        <p role="status">{localize('com_test_history_empty')}</p>
      )}
      <ul className="space-y-3">
        {records.data?.items.map((record) => (
          <li key={record.id} className="border-border-light space-y-2 rounded-lg border p-4">
            <h3 className="font-semibold break-words">{record.title}</h3>
            <p className="text-text-secondary text-sm break-words">
              {record.configuration.agentName ??
                record.configuration.agentId ??
                record.configuration.endpoint}{' '}
              · {record.configuration.model}
            </p>
            <time dateTime={record.createdAt}>{new Date(record.createdAt).toLocaleString()}</time>
            <p>
              {localize('com_test_elapsed', { ms: record.elapsedMs })}
              {record.tokens != null
                ? ` · ${localize('com_activity_total_tokens')}: ${record.tokens}`
                : ''}
            </p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setSelected(record.id)}>
                {localize('com_test_view')}
              </Button>
              <Button
                variant="outline"
                disabled={remove.isLoading}
                onClick={() => {
                  remove.reset();
                  setConfirm(record.id);
                }}
              >
                {localize('com_ui_delete')}
              </Button>
            </div>
            {confirm === record.id && (
              <div
                role="group"
                aria-label={localize('com_test_delete_confirm')}
                className="space-y-2"
              >
                <p>{localize('com_test_delete_confirm')}</p>
                {remove.isError && <p role="alert">{localize('com_test_history_failed')}</p>}
                <Button
                  variant="outline"
                  disabled={remove.isLoading}
                  onClick={() => setConfirm('')}
                >
                  {localize('com_ui_cancel')}
                </Button>
                <Button disabled={remove.isLoading} onClick={() => remove.mutate(record.id)}>
                  {localize('com_ui_confirm')}
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <div className="flex justify-end gap-2">
        <Button
          variant="outline"
          disabled={offset === 0}
          onClick={() => setOffset(Math.max(0, offset - (records.data?.limit ?? 20)))}
        >
          {localize('com_ui_prev')}
        </Button>
        <Button
          variant="outline"
          disabled={!records.data || offset + records.data.limit >= records.data.total}
          onClick={() => setOffset(offset + (records.data?.limit ?? 20))}
        >
          {localize('com_ui_next')}
        </Button>
      </div>
      {selected && (
        <section
          className="border-border-light space-y-3 rounded-lg border p-4"
          aria-label={localize('com_test_view')}
        >
          <Button variant="outline" onClick={() => setSelected('')}>
            {localize('com_ui_close')}
          </Button>
          {detail.isLoading && (
            <div role="status">
              <Spinner size={20} />
              {localize('com_ui_loading')}
            </div>
          )}
          {detail.isError && (
            <div role="alert">
              <p>{localize('com_test_history_failed')}</p>
              <Button variant="outline" onClick={() => void detail.refetch()}>
                {localize('com_ui_retry')}
              </Button>
            </div>
          )}
          {detail.data && (
            <>
              <h3 className="font-semibold">{detail.data.title}</h3>
              <h4>{localize('com_test_input')}</h4>
              <p className="break-words whitespace-pre-wrap">{detail.data.prompt}</p>
              <h4>{localize('com_test_output')}</h4>
              <p className="break-words whitespace-pre-wrap">{detail.data.output}</p>
              <h4>{localize('com_test_configuration_snapshot')}</h4>
              <pre className="overflow-auto text-sm">
                {JSON.stringify(detail.data.configuration, null, 2)}
              </pre>
            </>
          )}
        </section>
      )}
    </section>
  );
}
