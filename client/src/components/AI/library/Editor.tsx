import { useMemo, useRef } from 'react';
import { v4 } from 'uuid';
import { isAxiosError } from 'axios';
import { atom, useAtom } from 'jotai';
import { Upload } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  dataService,
  datasetFolderSchema,
  EModelEndpoint,
  EToolResources,
  MutationKeys,
  QueryKeys,
} from 'librechat-data-provider';
import {
  Button,
  Dropdown,
  Input,
  Label,
  Textarea,
  OGDialog,
  OGDialogContent,
  OGDialogHeader,
  OGDialogTitle,
  OGDialogDescription,
} from '@librechat/client';
import type { Dataset, DatasetInput, DatasetOrganization, TFile } from 'librechat-data-provider';
import { useUploadFileMutation } from '~/data-provider';
import { invalidateRecentFiles } from '~/utils/files';
import { useLocalize } from '~/hooks';

export default function Editor({
  record,
  files,
  organization,
  initialFolder,
  close,
  saved,
}: {
  record: Dataset | null;
  files: TFile[];
  organization?: DatasetOrganization;
  initialFolder: string;
  close: () => void;
  saved: (record: Dataset) => void;
}) {
  const localize = useLocalize();
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const state = useMemo(
    () =>
      atom({
        name: record?.name ?? '',
        description: record?.description ?? '',
        tags: record?.tags.join(', ') ?? '',
        folder: record?.folder ?? initialFolder,
        category: record?.category ?? '',
        fileIds: record?.fileIds ?? [],
        replacement: '',
        search: '',
        uploadFailed: false,
        folderInvalid: false,
      }),
    [record, initialFolder],
  );
  const [form, setForm] = useAtom(state);
  const patch = (values: Partial<typeof form>) => setForm((current) => ({ ...current, ...values }));
  const upload = useUploadFileMutation({
    onSuccess: (file) => {
      if (!file.embedded) {
        patch({ uploadFailed: true });
        return;
      }
      setForm((current) => ({
        ...current,
        replacement: '',
        fileIds: [
          ...new Set([...current.fileIds.filter((id) => id !== current.replacement), file.file_id]),
        ],
      }));
      void client.invalidateQueries([QueryKeys.files]);
      invalidateRecentFiles(client);
    },
    onError: () => patch({ uploadFailed: true }),
  });
  const write = useMutation(
    [MutationKeys.datasetSave],
    (data: DatasetInput) => dataService.saveDataset(data, record ?? undefined),
    {
      onSuccess: saved,
      onError: () => {
        void Promise.all([
          client.invalidateQueries([QueryKeys.datasets]),
          client.invalidateQueries([QueryKeys.datasetOrganization]),
        ]);
      },
    },
  );
  const busy = write.isLoading || upload.isLoading;
  const conflict = isAxiosError(write.error) && write.error.response?.status === 409;
  const unavailable =
    isAxiosError(write.error) && write.error.response?.data?.code === 'DATASET_FILES_UNAVAILABLE';
  const fallbackError = conflict ? 'com_dataset_conflict' : 'com_dataset_error';
  const errorKey = unavailable ? 'com_dataset_files_unavailable' : fallbackError;
  const visible = files.filter((file) =>
    file.filename.toLocaleLowerCase().includes(form.search.toLocaleLowerCase()),
  );
  const known = new Set(files.map((file) => file.file_id));
  const toggle = (id: string, checked: boolean) =>
    setForm((current) => ({
      ...current,
      fileIds: checked ? [...current.fileIds, id] : current.fileIds.filter((value) => value !== id),
    }));

  return (
    <OGDialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <OGDialogContent
        className="max-h-[90dvh] max-w-2xl overflow-y-auto"
        onInteractOutside={(event) => {
          if (busy) event.preventDefault();
        }}
        onEscapeKeyDown={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <OGDialogHeader>
          <OGDialogTitle>
            {localize(record ? 'com_dataset_edit' : 'com_dataset_create')}
          </OGDialogTitle>
          <OGDialogDescription>{localize('com_library_editor_hint')}</OGDialogDescription>
        </OGDialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy) return;
            if (!datasetFolderSchema.safeParse(form.folder).success) {
              patch({ folderInvalid: true });
              return;
            }
            write.mutate({
              name: form.name.trim(),
              description: form.description.trim(),
              tags: [
                ...new Set(
                  form.tags
                    .split(',')
                    .map((tag) => tag.trim())
                    .filter(Boolean),
                ),
              ],
              fileIds: form.fileIds,
              folder: form.folder.trim(),
              category: form.category.trim(),
            });
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="dataset-name">{localize('com_ui_name')}</Label>
              <Input
                id="dataset-name"
                required
                maxLength={200}
                value={form.name}
                disabled={busy}
                onChange={(event) => patch({ name: event.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="dataset-category">{localize('com_library_category')}</Label>
              <Input
                id="dataset-category"
                list="dataset-categories"
                maxLength={100}
                value={form.category}
                disabled={busy}
                placeholder={localize('com_library_category_placeholder')}
                onChange={(event) => patch({ category: event.target.value })}
              />
              <datalist id="dataset-categories">
                {organization?.categories.map(({ name }) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>
            <div className="space-y-1">
              <Label htmlFor="dataset-folder">{localize('com_library_folder')}</Label>
              <Input
                id="dataset-folder"
                list="dataset-folders"
                maxLength={300}
                value={form.folder}
                disabled={busy}
                aria-invalid={form.folderInvalid}
                placeholder={localize('com_library_folder_placeholder')}
                onChange={(event) => patch({ folder: event.target.value, folderInvalid: false })}
              />
              <datalist id="dataset-folders">
                {organization?.folders.map(({ path }) => (
                  <option key={path} value={path} />
                ))}
              </datalist>
              <p className="text-text-secondary text-xs">{localize('com_library_folder_hint')}</p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="dataset-tags">{localize('com_dataset_tags')}</Label>
              <Input
                id="dataset-tags"
                value={form.tags}
                disabled={busy}
                onChange={(event) => patch({ tags: event.target.value })}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="dataset-description">{localize('com_ui_description')}</Label>
            <Textarea
              id="dataset-description"
              maxLength={4000}
              value={form.description}
              disabled={busy}
              onChange={(event) => patch({ description: event.target.value })}
            />
          </div>
          <fieldset disabled={busy} className="space-y-3">
            <legend className="text-sm font-medium">
              {localize('com_dataset_documents')} · {form.fileIds.length}
            </legend>
            <div className="relative">
              <Input
                aria-label={localize('com_library_search_documents')}
                placeholder={localize('com_library_search_documents')}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.preventDefault();
                }}
                value={form.search}
                onChange={(event) => patch({ search: event.target.value })}
              />
            </div>
            <div className="border-border-light max-h-48 space-y-1 overflow-y-auto rounded-lg border p-2">
              {!visible.length && (
                <p className="text-text-secondary p-2 text-sm">
                  {localize('com_library_no_documents')}
                </p>
              )}
              {visible.map((file) => (
                <label
                  key={file.file_id}
                  className="hover:bg-surface-hover flex cursor-pointer items-center gap-3 rounded-md p-2 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={form.fileIds.includes(file.file_id)}
                    onChange={(event) => toggle(file.file_id, event.target.checked)}
                  />
                  <span className="min-w-0 break-all">{file.filename}</span>
                </label>
              ))}
              {form.fileIds
                .filter((id) => !known.has(id))
                .map((id) => (
                  <label key={id} className="flex items-center gap-3 p-2 text-sm">
                    <input type="checkbox" checked onChange={() => toggle(id, false)} />
                    {localize('com_dataset_missing_file', { id })}
                  </label>
                ))}
            </div>
          </fieldset>
          <details className="border-border-light rounded-lg border p-3">
            <summary className="cursor-pointer text-sm font-medium">
              {localize('com_library_upload_more')}
            </summary>
            <div className="mt-3 space-y-3">
              <p className="text-text-secondary text-xs">{localize('com_dataset_upload_note')}</p>
              <Dropdown
                ariaLabel={localize('com_dataset_replace')}
                value={form.replacement}
                disabled={busy}
                variant="field"
                searchable
                options={[
                  { value: '', label: localize('com_dataset_add_document') },
                  ...files
                    .filter((file) => form.fileIds.includes(file.file_id))
                    .map((file) => ({ value: file.file_id, label: file.filename })),
                ]}
                onChange={(replacement) => patch({ replacement })}
              />
              <input
                ref={input}
                type="file"
                className="sr-only"
                aria-label={localize('com_dataset_upload')}
                disabled={busy}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (!file || busy) return;
                  patch({ uploadFailed: false });
                  const data = new FormData();
                  data.append('file', file, encodeURIComponent(file.name));
                  data.append('file_id', v4());
                  data.append('endpoint', EModelEndpoint.agents);
                  data.append('message_file', 'true');
                  data.append('tool_resource', EToolResources.file_search);
                  upload.mutate(data);
                }}
              />
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => input.current?.click()}
              >
                <Upload aria-hidden="true" className="size-4" />
                {localize('com_dataset_upload')}
              </Button>
            </div>
          </details>
          {upload.isLoading && <p role="status">{localize('com_ui_knowledge_indexing')}</p>}
          {form.uploadFailed && <p role="alert">{localize('com_dataset_upload_failed')}</p>}
          {form.folderInvalid && <p role="alert">{localize('com_library_folder_invalid')}</p>}
          {write.isError && <p role="alert">{localize(errorKey)}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={close}>
              {localize('com_ui_cancel')}
            </Button>
            <Button type="submit" disabled={busy || !form.name.trim()}>
              {localize('com_ui_save')}
            </Button>
          </div>
        </form>
      </OGDialogContent>
    </OGDialog>
  );
}
