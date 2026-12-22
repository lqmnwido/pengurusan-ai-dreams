import { useState } from 'react';
import { v4 } from 'uuid';
import { isAxiosError } from 'axios';
import { Button, Input, Label, Spinner } from '@librechat/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  dataService,
  EModelEndpoint,
  EToolResources,
  MutationKeys,
  QueryKeys,
} from 'librechat-data-provider';
import type { Dataset, DatasetInput, TFile } from 'librechat-data-provider';
import { useGetFiles, useUploadFileMutation } from '~/data-provider';
import { useAuthContext, useLocalize } from '~/hooks';

function Editor({
  record,
  files,
  close,
  saved,
}: {
  record: Dataset | null;
  files: TFile[];
  close: () => void;
  saved: (record: Dataset) => void;
}) {
  const localize = useLocalize();
  const client = useQueryClient();
  const [name, setName] = useState(record?.name ?? '');
  const [description, setDescription] = useState(record?.description ?? '');
  const [tags, setTags] = useState(record?.tags.join(', ') ?? '');
  const [fileIds, setFileIds] = useState(record?.fileIds ?? []);
  const [replacement, setReplacement] = useState('');
  const [uploadFailed, setUploadFailed] = useState(false);
  const upload = useUploadFileMutation({
    onSuccess: (file) => {
      if (!file.embedded) {
        setUploadFailed(true);
        return;
      }
      setFileIds((current) => [
        ...new Set([...current.filter((id) => id !== replacement), file.file_id]),
      ]);
      setReplacement('');
    },
    onError: () => setUploadFailed(true),
  });
  const write = useMutation(
    [MutationKeys.datasetSave],
    (input: DatasetInput) => dataService.saveDataset(input, record ?? undefined),
    {
      onSuccess: saved,
      onError: () => {
        void client.invalidateQueries([QueryKeys.datasets]);
      },
    },
  );
  const busy = write.isLoading || upload.isLoading;
  const conflict = isAxiosError(write.error) && write.error.response?.status === 409;
  const unavailable =
    isAxiosError(write.error) && write.error.response?.data?.code === 'DATASET_FILES_UNAVAILABLE';
  const fallbackError = conflict ? 'com_dataset_conflict' : 'com_dataset_error';
  const errorLabel = unavailable ? 'com_dataset_files_unavailable' : fallbackError;
  return (
    <form
      className="border-border-light space-y-4 rounded-lg border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy)
          write.mutate({
            name: name.trim(),
            description: description.trim(),
            tags: [
              ...new Set(
                tags
                  .split(',')
                  .map((tag) => tag.trim())
                  .filter(Boolean),
              ),
            ],
            fileIds,
          });
      }}
    >
      <h3 className="font-semibold">
        {localize(record ? 'com_dataset_edit' : 'com_dataset_create')}
      </h3>
      <div className="space-y-1">
        <Label htmlFor="dataset-name">{localize('com_ui_name')}</Label>
        <Input
          id="dataset-name"
          required
          maxLength={200}
          value={name}
          disabled={busy}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="dataset-description">{localize('com_ui_description')}</Label>
        <textarea
          id="dataset-description"
          maxLength={4000}
          value={description}
          disabled={busy}
          onChange={(e) => setDescription(e.target.value)}
          className="border-border-light bg-surface-primary w-full rounded-md border p-2"
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="dataset-tags">{localize('com_dataset_tags')}</Label>
        <Input
          id="dataset-tags"
          value={tags}
          disabled={busy}
          onChange={(e) => setTags(e.target.value)}
        />
      </div>
      <fieldset disabled={busy} className="space-y-2">
        <legend>{localize('com_dataset_documents')}</legend>
        {files.map((file) => (
          <label key={file.file_id} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={fileIds.includes(file.file_id)}
              onChange={(e) =>
                setFileIds((current) =>
                  e.target.checked
                    ? [...current, file.file_id]
                    : current.filter((id) => id !== file.file_id),
                )
              }
            />
            {file.filename}
          </label>
        ))}
        {fileIds
          .filter((id) => !files.some((file) => file.file_id === id))
          .map((id) => (
            <label key={id} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked
                onChange={() => setFileIds((current) => current.filter((value) => value !== id))}
              />
              {localize('com_dataset_missing_file', { id })}
            </label>
          ))}
      </fieldset>
      <p className="text-text-secondary text-sm">{localize('com_dataset_upload_note')}</p>
      <div className="space-y-1">
        <Label htmlFor="dataset-replacement">{localize('com_dataset_replace')}</Label>
        <select
          id="dataset-replacement"
          value={replacement}
          disabled={busy}
          onChange={(e) => setReplacement(e.target.value)}
          className="border-border-light bg-surface-primary w-full rounded-md border p-2"
        >
          <option value="">{localize('com_dataset_add_document')}</option>
          {files
            .filter((file) => fileIds.includes(file.file_id))
            .map((file) => (
              <option key={file.file_id} value={file.file_id}>
                {file.filename}
              </option>
            ))}
        </select>
      </div>
      <input
        type="file"
        aria-label={localize('com_dataset_upload')}
        disabled={busy}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (!file) return;
          setUploadFailed(false);
          const data = new FormData();
          data.append('file', file, encodeURIComponent(file.name));
          data.append('file_id', v4());
          data.append('endpoint', EModelEndpoint.agents);
          data.append('message_file', 'true');
          data.append('tool_resource', EToolResources.file_search);
          upload.mutate(data);
        }}
      />
      {upload.isLoading && <p role="status">{localize('com_ui_knowledge_indexing')}</p>}
      {uploadFailed && <p role="alert">{localize('com_dataset_upload_failed')}</p>}
      {write.isError && <p role="alert">{localize(errorLabel)}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={close}>
          {localize('com_ui_cancel')}
        </Button>
        <Button type="submit" disabled={busy || !name.trim()}>
          {localize('com_ui_save')}
        </Button>
      </div>
    </form>
  );
}

export default function Datasets() {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const client = useQueryClient();
  const [offset, setOffset] = useState(0);
  const [editing, setEditing] = useState<Dataset | null | undefined>();
  const [deleting, setDeleting] = useState<Dataset | null>(null);
  const [notice, setNotice] = useState(false);
  const records = useQuery(
    [QueryKeys.datasets, user?.id, offset],
    () => dataService.listDatasets(offset),
    { retry: false },
  );
  const files = useGetFiles<TFile[]>({
    select: (items) =>
      items.filter((file) => file.embedded && file.context === 'message_attachment'),
  });
  const remove = useMutation(
    [MutationKeys.datasetDelete],
    (record: Dataset) => dataService.deleteDataset(record.id, record.revision),
    {
      onError: () => {
        void client.invalidateQueries([QueryKeys.datasets]);
      },
      onSuccess: async () => {
        setDeleting(null);
        setOffset(0);
        await client.invalidateQueries([QueryKeys.datasets]);
      },
    },
  );
  return (
    <section className="space-y-4" aria-label={localize('com_ai_datasets')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{localize('com_ai_datasets')}</h2>
        <Button
          disabled={editing !== undefined}
          onClick={() => {
            setNotice(false);
            setEditing(null);
          }}
        >
          {localize('com_dataset_create')}
        </Button>
      </div>
      <p className="text-text-secondary text-sm">{localize('com_dataset_note')}</p>
      {notice && <p role="status">{localize('com_dataset_saved')}</p>}
      {(records.isLoading || files.isLoading) && (
        <div role="status">
          <Spinner size={20} />
          {localize('com_ui_loading')}
        </div>
      )}
      {(records.isError || files.isError) && (
        <div role="alert">
          <p>{localize('com_dataset_error')}</p>
          <Button
            variant="outline"
            onClick={() => {
              if (records.isError) void records.refetch();
              if (files.isError) void files.refetch();
            }}
          >
            {localize('com_ui_retry')}
          </Button>
        </div>
      )}
      {editing !== undefined && !files.isLoading && !files.isError && (
        <Editor
          key={editing?.id ?? 'new'}
          record={editing}
          files={files.data ?? []}
          close={() => setEditing(undefined)}
          saved={() => {
            setEditing(undefined);
            setNotice(true);
            setOffset(0);
            void client.invalidateQueries([QueryKeys.datasets]);
          }}
        />
      )}
      {!records.isLoading && !records.isError && !records.data?.items.length && (
        <p role="status">{localize('com_dataset_empty')}</p>
      )}
      <ul className="space-y-3">
        {records.data?.items.map((record) => (
          <li key={record.id} className="border-border-light space-y-2 rounded-lg border p-4">
            <h3 className="font-semibold break-words">{record.name}</h3>
            <p className="break-words whitespace-pre-wrap">{record.description}</p>
            <p className="text-text-secondary text-sm">
              {localize('com_dataset_count', { count: record.fileIds.length })} ·{' '}
              {record.tags.join(', ')}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                disabled={editing !== undefined || remove.isLoading}
                onClick={() => setEditing(record)}
              >
                {localize('com_ui_edit')}
              </Button>
              <Button
                variant="outline"
                disabled={editing !== undefined || remove.isLoading}
                onClick={() => {
                  remove.reset();
                  setDeleting(record);
                }}
              >
                {localize('com_ui_delete')}
              </Button>
            </div>
            {deleting?.id === record.id && (
              <div
                role="group"
                aria-label={localize('com_dataset_delete_confirm')}
                className="space-y-2"
              >
                <p>{localize('com_dataset_delete_confirm')}</p>
                {remove.isError && <p role="alert">{localize('com_dataset_error')}</p>}
                <Button
                  variant="outline"
                  disabled={remove.isLoading}
                  onClick={() => setDeleting(null)}
                >
                  {localize('com_ui_cancel')}
                </Button>
                <Button disabled={remove.isLoading} onClick={() => remove.mutate(record)}>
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
          disabled={offset === 0 || editing !== undefined}
          onClick={() => setOffset(Math.max(0, offset - (records.data?.limit ?? 20)))}
        >
          {localize('com_ui_prev')}
        </Button>
        <Button
          variant="outline"
          disabled={
            !records.data ||
            offset + records.data.limit >= records.data.total ||
            editing !== undefined
          }
          onClick={() => setOffset(offset + (records.data?.limit ?? 20))}
        >
          {localize('com_ui_next')}
        </Button>
      </div>
    </section>
  );
}
