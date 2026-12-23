import { Link, useSearchParams } from 'react-router-dom';
import { Button, Input, Spinner } from '@librechat/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dataService, MutationKeys, QueryKeys } from 'librechat-data-provider';
import { ArrowLeft, ArrowRight, Database, FileText, Folder, RefreshCw, Search } from 'lucide-react';
import type { KnowledgeImport, KnowledgeSource } from 'librechat-data-provider';
import { formatFileSize, invalidateRecentFiles } from '~/utils/files';
import { useLocalize } from '~/hooks';

type BucketSource = Extract<KnowledgeSource, { kind: 'minio' }>;

export default function Bucket({ source, bucket }: { source: BucketSource; bucket: string }) {
  const localize = useLocalize();
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const prefix = params.get('prefix') ?? '';
  const cursor = params.get('cursor') ?? undefined;
  const query = { sourceId: source.id, bucket, prefix, cursor };
  const page = useQuery([QueryKeys.knowledgeBucket, query], () =>
    dataService.getKnowledgeBucket(query),
  );
  const imported = useMutation(
    [MutationKeys.knowledgeImport],
    async (input: KnowledgeImport) => {
      const file = await dataService.importKnowledgeFile(input);
      if (!file.embedded) throw new Error('KNOWLEDGE_INDEXING_INCOMPLETE');
      return file;
    },
    {
      onSuccess: () => {
        void client.invalidateQueries([QueryKeys.files]);
        invalidateRecentFiles(client);
      },
    },
  );
  const open = (path: string, nextCursor?: string) => {
    const next = new URLSearchParams({ source: source.id, bucket });
    if (path) next.set('prefix', path);
    if (nextCursor) next.set('cursor', nextCursor);
    setParams(next);
  };
  const parent = prefix.replace(/\/$/, '').split('/').slice(0, -1).join('/');
  const path = prefix.split('/');
  const directory = prefix.slice(0, prefix.lastIndexOf('/') + 1);

  return (
    <section aria-label={bucket} className="space-y-5">
      <Button variant="ghost" size="sm" asChild>
        <Link to="/ai/datasets/sources">
          <ArrowLeft className="size-4" aria-hidden="true" />
          {localize('com_sources_back')}
        </Link>
      </Button>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="bg-surface-secondary text-text-secondary rounded-lg p-3">
            <Database className="size-6" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-xl font-semibold break-all">{bucket}</h2>
            <p className="text-text-secondary text-sm">{source.name}</p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={page.isFetching}
          onClick={() => void page.refetch()}
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          {localize('com_ui_refresh')}
        </Button>
      </div>
      <nav
        aria-label={localize('com_sources_path')}
        className="flex flex-wrap items-center gap-1 text-sm"
      >
        <Button variant="link" size="sm" onClick={() => open('')}>
          {bucket}
        </Button>
        {path.map((segment, index) => {
          if (!segment) return null;
          const location = `${path.slice(0, index + 1).join('/')}${index < path.length - 1 ? '/' : ''}`;
          return (
            <span className="flex min-w-0 items-center gap-1" key={location}>
              <span aria-hidden="true">/</span>
              <Button
                variant="link"
                size="sm"
                className="h-auto break-all whitespace-normal"
                onClick={() => open(location)}
              >
                {segment}
              </Button>
            </span>
          );
        })}
      </nav>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get('prefix');
          open(typeof value === 'string' ? value : '');
        }}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <label htmlFor="bucket-prefix" className="text-sm font-medium">
            {localize('com_sources_search')}
          </label>
          <Input
            key={prefix}
            id="bucket-prefix"
            name="prefix"
            defaultValue={prefix}
            maxLength={1024}
            placeholder={localize('com_sources_search_placeholder')}
          />
        </div>
        <Button type="submit" variant="outline">
          <Search className="size-4" aria-hidden="true" />
          {localize('com_ui_search')}
        </Button>
      </form>
      <p className="text-text-secondary text-xs">{localize('com_sources_search_hint')}</p>
      {imported.isLoading && (
        <p role="status" className="flex items-center gap-2 text-sm">
          <Spinner size={16} />
          {localize('com_ui_knowledge_indexing')}
        </p>
      )}
      {imported.isSuccess && (
        <p role="status" className="text-sm">
          {localize('com_ui_knowledge_indexed')}
        </p>
      )}
      {imported.isError && (
        <p role="alert" className="text-sm">
          {localize('com_ui_knowledge_import_failed')}
        </p>
      )}
      {page.isLoading && (
        <div role="status" className="flex items-center gap-2 py-8">
          <Spinner size={20} />
          {localize('com_ui_loading')}
        </div>
      )}
      {!page.isLoading && page.isError && (
        <div role="alert" className="bg-surface-secondary space-y-3 rounded-lg p-5">
          <p>{localize('com_sources_load_error')}</p>
          <Button variant="outline" onClick={() => void page.refetch()}>
            {localize('com_ui_retry')}
          </Button>
        </div>
      )}
      {!page.isLoading && !page.isError && page.data && (
        <div
          className="border-border-light overflow-hidden rounded-xl border"
          aria-busy={page.isFetching}
        >
          <div className="bg-surface-secondary border-border-light flex items-center justify-between gap-3 border-b px-4 py-3">
            <h3 className="text-sm font-semibold">{localize('com_sources_contents')}</h3>
            {prefix && (
              <Button variant="ghost" size="sm" onClick={() => open(parent ? `${parent}/` : '')}>
                <ArrowLeft className="size-4" aria-hidden="true" />
                {localize('com_sources_parent')}
              </Button>
            )}
          </div>
          {!page.data.folders.length && !page.data.objects.length && (
            <p role="status" className="text-text-secondary p-8 text-center text-sm">
              {localize('com_sources_empty')}
            </p>
          )}
          {(page.data.folders.length > 0 || page.data.objects.length > 0) && (
            <div
              className="overflow-x-auto"
              role="region"
              aria-label={localize('com_sources_contents')}
              tabIndex={0}
            >
              <table className="w-full text-left text-sm">
                <thead className="text-text-secondary border-border-light border-b">
                  <tr>
                    <th scope="col" className="min-w-48 px-4 py-3 font-medium">
                      {localize('com_ui_name')}
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      {localize('com_ui_size')}
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      {localize('com_sources_modified')}
                    </th>
                    <th scope="col" className="px-4 py-3">
                      <span className="sr-only">{localize('com_sources_actions')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-border-light divide-y">
                  {page.data.folders.map((folder) => (
                    <tr key={folder} className="hover:bg-surface-hover">
                      <td className="px-4 py-3" colSpan={4}>
                        <Button
                          variant="ghost"
                          className="h-auto max-w-full justify-start text-left break-all whitespace-normal"
                          onClick={() => open(folder)}
                        >
                          <Folder className="size-4 shrink-0" aria-hidden="true" />
                          {folder.slice(directory.length) || folder}
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {page.data.objects.map((object) => (
                    <tr key={object.key} className="hover:bg-surface-hover">
                      <th scope="row" className="max-w-md px-4 py-3 font-normal">
                        <span className="flex items-center gap-2">
                          <FileText
                            className="text-text-secondary size-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span className="break-all" title={object.key}>
                            {object.key.slice(directory.length) || object.key}
                          </span>
                        </span>
                      </th>
                      <td className="px-4 py-3 whitespace-nowrap">{formatFileSize(object.size)}</td>
                      <td className="text-text-secondary px-4 py-3 whitespace-nowrap">
                        {object.modified ? (
                          <time dateTime={object.modified}>
                            {new Date(object.modified).toLocaleString()}
                          </time>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={imported.isLoading}
                          aria-label={localize('com_sources_import_file', { name: object.key })}
                          onClick={() =>
                            imported.mutate({ sourceId: source.id, bucket, path: object.key })
                          }
                        >
                          {localize('com_sources_import')}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="border-border-light flex justify-end gap-2 border-t px-4 py-3">
            <Button
              variant="outline"
              size="sm"
              disabled={!cursor || page.isFetching}
              onClick={() => open(prefix)}
            >
              {localize('com_sources_first_page')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!page.data.nextCursor || page.isFetching}
              onClick={() => open(prefix, page.data.nextCursor)}
            >
              {localize('com_ui_next')}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
