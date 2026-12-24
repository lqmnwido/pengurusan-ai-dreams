import { useMemo } from 'react';
import { isAxiosError } from 'axios';
import { atom, useAtom } from 'jotai';
import { useSearchParams } from 'react-router-dom';
import { Button, Dropdown, Input, Spinner } from '@librechat/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dataService, MutationKeys, QueryKeys } from 'librechat-data-provider';
import {
  FileText,
  Folder as FolderIcon,
  FolderPlus,
  Library,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import type { Dataset, DatasetFilters, TFile } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import { useAuthContext, useLocalize } from '~/hooks';
import { useGetFiles } from '~/data-provider';
import Documents from './library/Documents';
import Heading from './workspace/Heading';
import Confirm from './library/Confirm';
import Editor from './library/Editor';
import Folder from './library/Folder';

interface LibraryState {
  editing?: Dataset | null;
  inspecting?: Dataset;
  deleting: Dataset | null;
  folderOpen: boolean;
  folderDeleting?: string;
  notice: boolean;
}

export default function Datasets({ documents }: { documents?: ReactNode }) {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const state = useMemo(
    () =>
      atom<LibraryState>({
        editing: undefined,
        deleting: null,
        folderOpen: false,
        folderDeleting: undefined,
        notice: false,
      }),
    [],
  );
  const [ui, setUi] = useAtom(state);
  const patch = (values: Partial<typeof ui>) => setUi((current) => ({ ...current, ...values }));
  const parsedOffset = Number(params.get('offset') ?? 0);
  const offset = Number.isSafeInteger(parsedOffset) && parsedOffset >= 0 ? parsedOffset : 0;
  const folder = params.has('folder') ? (params.get('folder') ?? '') : undefined;
  const category = params.get('category') ?? '';
  const q = params.get('q') ?? '';
  const showingFiles = params.get('view') === 'files' && documents != null;
  const filters: DatasetFilters = {
    ...(folder !== undefined ? { folder } : {}),
    ...(category ? { category } : {}),
    ...(q ? { q } : {}),
  };
  const navigate = (values: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    next.delete('offset');
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) next.delete(key);
      else next.set(key, value);
    }
    setParams(next);
  };
  const records = useQuery(
    [QueryKeys.datasets, user?.id, offset, filters],
    () => dataService.listDatasets(offset, filters),
    { retry: false, enabled: !showingFiles },
  );
  const organization = useQuery(
    [QueryKeys.datasetOrganization, user?.id],
    dataService.getDatasetOrganization,
    { retry: false },
  );
  const files = useGetFiles<TFile[]>({
    select: (items) =>
      items.filter((file) => file.embedded && file.context === 'message_attachment'),
  });
  const invalidate = async () => {
    await Promise.all([
      client.invalidateQueries([QueryKeys.datasets]),
      client.invalidateQueries([QueryKeys.datasetOrganization]),
    ]);
  };
  const remove = useMutation(
    [MutationKeys.datasetDelete],
    (record: Dataset) => dataService.deleteDataset(record.id, record.revision),
    {
      onError: () => {
        void invalidate();
      },
      onSuccess: async () => {
        patch({ deleting: null });
        navigate({ offset: undefined });
        await invalidate();
      },
    },
  );
  const removeFolder = useMutation(
    [MutationKeys.datasetFolderDelete],
    dataService.deleteDatasetFolder,
    {
      onSuccess: async () => {
        patch({ folderDeleting: undefined });
        navigate({ folder: undefined });
        await invalidate();
      },
    },
  );
  const folderHasContents = organization.data?.folders.some(
    (item) =>
      (item.path === folder && item.count > 0) || (folder && item.path.startsWith(`${folder}/`)),
  );
  const removeError =
    isAxiosError(remove.error) && remove.error.response?.status === 409
      ? 'com_dataset_conflict'
      : 'com_dataset_error';
  const folderError =
    isAxiosError(removeFolder.error) && removeFolder.error.response?.status === 409
      ? 'com_library_folder_not_empty'
      : 'com_library_folder_error';
  const title =
    folder === undefined ? localize('com_library_all') : folder || localize('com_library_unfiled');
  const busy = ui.editing !== undefined || remove.isLoading;
  return (
    <section className="space-y-5" aria-label={localize('com_ai_datasets')}>
      <Heading
        title={localize('com_library_title')}
        description={localize('com_library_subtitle')}
        count={organization.data?.total}
      >
        {!showingFiles && (
          <div className="flex gap-2">
            <Button variant="outline" disabled={busy} onClick={() => patch({ folderOpen: true })}>
              <FolderPlus aria-hidden="true" className="size-4" />
              {localize('com_library_new_folder')}
            </Button>
            <Button
              disabled={busy || files.isLoading || files.isError}
              onClick={() => patch({ editing: null, notice: false })}
            >
              <Plus aria-hidden="true" className="size-4" />
              {localize('com_dataset_create')}
            </Button>
          </div>
        )}
      </Heading>
      {documents != null && (
        <nav
          aria-label={localize('com_library_views')}
          className="border-border-light flex gap-1 border-b pb-3"
        >
          <Button
            variant={showingFiles ? 'ghost' : 'secondary'}
            size="sm"
            aria-pressed={!showingFiles}
            onClick={() => navigate({ view: undefined })}
          >
            <Library className="size-4" aria-hidden="true" />
            {localize('com_library_datasets')}
          </Button>
          <Button
            variant={showingFiles ? 'secondary' : 'ghost'}
            size="sm"
            aria-pressed={showingFiles}
            onClick={() => navigate({ view: 'files' })}
          >
            <FileText className="size-4" aria-hidden="true" />
            {localize('com_library_indexed')}
            {files.data ? <span className="text-text-secondary">{files.data.length}</span> : null}
          </Button>
        </nav>
      )}
      {showingFiles ? (
        documents
      ) : (
        <div className="flex min-w-0 flex-col gap-5 md:flex-row">
          <aside className="space-y-2 md:w-52 md:shrink-0">
            <h3 className="text-text-secondary text-xs font-medium">
              {localize('com_library_folders')}
            </h3>
            <nav
              aria-label={localize('com_library_folders')}
              className="flex gap-1 overflow-x-auto md:flex-col"
            >
              <Button
                variant="nav"
                size="sm"
                className="min-w-0 shrink-0 justify-start"
                aria-pressed={folder === undefined}
                onClick={() => navigate({ folder: undefined })}
              >
                <Library aria-hidden="true" className="size-4 shrink-0" />
                <span className="flex-1 text-left">{localize('com_library_all')}</span>
                <span className="text-xs">{organization.data?.total ?? '—'}</span>
              </Button>
              <Button
                variant="nav"
                size="sm"
                className="min-w-0 shrink-0 justify-start"
                aria-pressed={folder === ''}
                onClick={() => navigate({ folder: '' })}
              >
                <FolderIcon aria-hidden="true" className="size-4 shrink-0" />
                <span className="flex-1 text-left">{localize('com_library_unfiled')}</span>
                <span className="text-xs">{organization.data?.unfiled ?? '—'}</span>
              </Button>
              {organization.data?.folders.map((item) => (
                <Button
                  key={item.path}
                  variant="nav"
                  size="sm"
                  className="min-w-0 shrink-0 justify-start"
                  title={item.path}
                  aria-pressed={folder === item.path}
                  onClick={() => navigate({ folder: item.path })}
                >
                  <FolderIcon aria-hidden="true" className="size-4 shrink-0" />
                  <span className="flex-1 truncate text-left">
                    {item.path.split('/').join(' / ')}
                  </span>
                  <span className="text-xs">{item.count}</span>
                </Button>
              ))}
            </nav>
            {organization.isLoading && <Spinner size={16} />}
            {organization.isError && (
              <div role="alert" className="space-y-2 text-sm">
                <p>{localize('com_library_folder_error')}</p>
                <Button variant="outline" size="sm" onClick={() => void organization.refetch()}>
                  {localize('com_ui_retry')}
                </Button>
              </div>
            )}
          </aside>
          <div className="min-w-0 flex-1 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="min-w-0 font-medium break-all">{title}</h3>
              {folder && !folderHasContents && !organization.isLoading && !organization.isError && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    removeFolder.reset();
                    patch({ folderDeleting: folder });
                  }}
                >
                  <Trash2 aria-hidden="true" className="size-4" />
                  {localize('com_library_delete_folder')}
                </Button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <form
                className="flex min-w-0 flex-1 gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const search = new FormData(event.currentTarget).get('q');
                  navigate({
                    q: typeof search === 'string' && search.trim() ? search.trim() : undefined,
                  });
                }}
              >
                <div className="relative min-w-0 flex-1">
                  <Input
                    key={q}
                    name="q"
                    maxLength={200}
                    defaultValue={q}
                    aria-label={localize('com_library_search')}
                    placeholder={localize('com_library_search')}
                  />
                </div>
                <Button type="submit" variant="outline">
                  <Search aria-hidden="true" className="size-4" />
                  {localize('com_ui_search')}
                </Button>
              </form>
              <Dropdown
                className="w-full sm:w-52"
                ariaLabel={localize('com_library_category')}
                variant="field"
                searchable
                value={category}
                options={[
                  { value: '', label: localize('com_library_all_categories') },
                  ...(organization.data?.categories ?? []).map(({ name, count }) => ({
                    value: name,
                    label: `${name} (${count})`,
                  })),
                ]}
                onChange={(value) => navigate({ category: value || undefined })}
              />
            </div>
            {ui.notice && (
              <p role="status" className="text-sm">
                {localize('com_dataset_saved')}
              </p>
            )}
            {(records.isLoading || files.isLoading) && (
              <div role="status" className="flex items-center gap-2 py-8">
                <Spinner size={20} />
                {localize('com_ui_loading')}
              </div>
            )}
            {(records.isError || files.isError) && (
              <div role="alert" className="space-y-2">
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
            {!records.isLoading && !records.isError && !records.data?.items.length && (
              <div
                role="status"
                className="border-border-light space-y-2 rounded-xl border border-dashed p-8 text-center"
              >
                <FolderIcon className="text-text-secondary mx-auto size-7" aria-hidden="true" />
                <p className="font-medium">
                  {localize(
                    q || category || folder !== undefined
                      ? 'com_library_no_results'
                      : 'com_dataset_empty',
                  )}
                </p>
                <p className="text-text-secondary text-sm">{localize('com_library_empty_hint')}</p>
              </div>
            )}
            {!!records.data?.items.length && (
              <div className="border-border-light overflow-hidden rounded-xl border">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-surface-secondary text-text-secondary">
                      <tr>
                        <th scope="col" className="min-w-48 px-4 py-3 font-medium">
                          {localize('com_ui_name')}
                        </th>
                        <th scope="col" className="px-4 py-3 font-medium">
                          {localize('com_library_category')}
                        </th>
                        <th scope="col" className="px-4 py-3 font-medium">
                          {localize('com_dataset_documents')}
                        </th>
                        <th scope="col" className="px-4 py-3 font-medium">
                          {localize('com_library_updated')}
                        </th>
                        <th scope="col">
                          <span className="sr-only">{localize('com_sources_actions')}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-border-light divide-y">
                      {records.data.items.map((record) => (
                        <tr key={record.id} className="hover:bg-surface-hover">
                          <th scope="row" className="max-w-md px-4 py-3 text-left font-normal">
                            <button
                              type="button"
                              disabled={busy || files.isLoading || files.isError}
                              onClick={() => patch({ editing: record, notice: false })}
                              className="text-left"
                            >
                              <span className="flex items-center gap-2 font-medium">
                                <Library
                                  className="text-text-secondary size-4 shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="break-words">{record.name}</span>
                              </span>
                              <span
                                className="text-text-secondary mt-1 block truncate text-xs"
                                title={record.description}
                              >
                                {record.description ||
                                  record.folder ||
                                  localize('com_library_unfiled')}
                              </span>
                              {record.tags.length > 0 && (
                                <span className="text-text-secondary mt-1 block truncate text-xs">
                                  {record.tags.join(' · ')}
                                </span>
                              )}
                            </button>
                          </th>
                          <td className="px-4 py-3">{record.category || '—'}</td>
                          <td className="px-4 py-3">
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={files.isLoading || files.isError}
                              aria-label={localize('com_workspace_view_documents', {
                                name: record.name,
                              })}
                              onClick={() => patch({ inspecting: record })}
                            >
                              {record.fileIds.length}
                            </Button>
                          </td>
                          <td className="text-text-secondary px-4 py-3 whitespace-nowrap">
                            <time dateTime={record.updatedAt}>
                              {new Date(record.updatedAt).toLocaleDateString()}
                            </time>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex justify-end gap-1">
                              <Button
                                variant="row-action"
                                size="icon-sm"
                                disabled={busy || files.isError}
                                aria-label={localize('com_ui_edit')}
                                onClick={() => patch({ editing: record, notice: false })}
                              >
                                <Pencil className="size-4" aria-hidden="true" />
                              </Button>
                              <Button
                                variant="row-action"
                                size="icon-sm"
                                disabled={busy}
                                aria-label={localize('com_ui_delete')}
                                onClick={() => {
                                  remove.reset();
                                  patch({ deleting: record });
                                }}
                              >
                                <Trash2 className="size-4" aria-hidden="true" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            {records.data && records.data.total > 0 && (
              <footer className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-text-secondary text-xs">
                  {localize('com_library_page', {
                    start: Math.min(offset + 1, records.data.total),
                    end: Math.min(offset + records.data.items.length, records.data.total),
                    total: records.data.total,
                  })}
                </p>
                {(records.data.total > records.data.limit || offset > 0) && (
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={offset === 0 || busy}
                      onClick={() =>
                        navigate({
                          offset: String(Math.max(0, offset - (records.data?.limit ?? 20))),
                        })
                      }
                    >
                      {localize('com_ui_prev')}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={offset + records.data.limit >= records.data.total || busy}
                      onClick={() =>
                        navigate({ offset: String(offset + (records.data?.limit ?? 20)) })
                      }
                    >
                      {localize('com_ui_next')}
                    </Button>
                  </div>
                )}
              </footer>
            )}
          </div>
        </div>
      )}
      {ui.deleting && (
        <Confirm
          title={localize('com_ui_delete')}
          description={localize('com_dataset_delete_confirm')}
          subject={ui.deleting.name}
          pending={remove.isLoading}
          error={remove.isError ? localize(removeError) : undefined}
          close={() => patch({ deleting: null })}
          confirm={() => {
            if (ui.deleting) remove.mutate(ui.deleting);
          }}
        />
      )}
      {ui.folderDeleting && (
        <Confirm
          title={localize('com_library_delete_folder')}
          description={localize('com_library_delete_folder_hint')}
          subject={ui.folderDeleting}
          pending={removeFolder.isLoading}
          error={removeFolder.isError ? localize(folderError) : undefined}
          close={() => patch({ folderDeleting: undefined })}
          confirm={() => {
            if (ui.folderDeleting) removeFolder.mutate(ui.folderDeleting);
          }}
        />
      )}
      {ui.inspecting && (
        <Documents
          record={ui.inspecting}
          files={files.data ?? []}
          close={() => patch({ inspecting: undefined })}
          edit={() => patch({ editing: ui.inspecting, inspecting: undefined, notice: false })}
        />
      )}
      {ui.editing !== undefined && !files.isLoading && !files.isError && (
        <Editor
          key={ui.editing?.id ?? 'new'}
          record={ui.editing}
          files={files.data ?? []}
          organization={organization.data}
          initialFolder={folder ?? ''}
          close={() => patch({ editing: undefined })}
          saved={(record) => {
            patch({ editing: undefined, notice: true });
            navigate({
              offset: undefined,
              folder: folder === undefined ? undefined : (record.folder ?? ''),
              q: undefined,
              category:
                category && record.category !== category ? undefined : category || undefined,
            });
            void invalidate();
          }}
        />
      )}
      {ui.folderOpen && (
        <Folder
          parent={folder ?? ''}
          close={() => patch({ folderOpen: false })}
          saved={(path) => {
            patch({ folderOpen: false });
            navigate({ folder: path });
            void invalidate();
          }}
        />
      )}
    </section>
  );
}
