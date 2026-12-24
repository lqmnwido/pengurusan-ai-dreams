import { useMemo, useRef } from 'react';
import { v4 } from 'uuid';
import { atom, useAtom } from 'jotai';
import { FileText, Upload } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Dropdown, Input, Label, Spinner } from '@librechat/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  dataService,
  EModelEndpoint,
  EToolResources,
  FileContext,
  MutationKeys,
  QueryKeys,
} from 'librechat-data-provider';
import type { KnowledgeImport, TFile } from 'librechat-data-provider';
import { formatFileSize, invalidateRecentFiles } from '~/utils/files';
import { useGetFiles, useUploadFileMutation } from '~/data-provider';
import Datasets from '~/components/AI/Datasets';
import { useLocalize } from '~/hooks';

function Documents() {
  const localize = useLocalize();
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [params] = useSearchParams();
  const requestedSource = params.get('importSource') ?? '';
  const requestedDocument = params.get('document') ?? '';
  const state = useMemo(
    () =>
      atom({
        sourceId: requestedSource,
        bucket: '',
        search: requestedDocument,
        notice: false,
        error: false,
        importing: !!requestedSource,
      }),
    [requestedSource, requestedDocument],
  );
  const [ui, setUi] = useAtom(state);
  const patch = (values: Partial<typeof ui>) => setUi((current) => ({ ...current, ...values }));
  const files = useGetFiles<TFile[]>({
    select: (items) =>
      items.filter((file) => file.embedded && file.context === FileContext.message_attachment),
  });
  const sources = useQuery([QueryKeys.knowledgeSources], dataService.getKnowledgeSources, {
    enabled: ui.importing,
  });
  const source = sources.data?.find(({ id }) => id === ui.sourceId);
  const success = (file: TFile) => {
    if (!file.embedded) {
      patch({ error: true });
      return;
    }
    patch({ notice: true });
    void client.invalidateQueries([QueryKeys.files]);
    invalidateRecentFiles(client);
  };
  const upload = useUploadFileMutation({
    onSuccess: success,
    onError: () => patch({ error: true }),
  });
  const imported = useMutation([MutationKeys.knowledgeImport], dataService.importKnowledgeFile, {
    onSuccess: success,
    onError: () => patch({ error: true }),
  });
  const busy = upload.isLoading || imported.isLoading;
  const visible =
    files.data?.filter((file) =>
      file.filename.toLocaleLowerCase().includes(ui.search.toLocaleLowerCase()),
    ) ?? [];
  return (
    <section className="space-y-4" aria-label={localize('com_library_indexed')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-0 flex-1">
          <Input
            aria-label={localize('com_library_search_documents')}
            placeholder={localize('com_library_search_documents')}
            value={ui.search}
            onChange={(event) => patch({ search: event.target.value })}
          />
        </div>
        <Button disabled={busy} onClick={() => input.current?.click()}>
          <Upload aria-hidden="true" className="size-4" />
          {localize('com_ui_knowledge_upload')}
        </Button>
      </div>
      <input
        ref={input}
        type="file"
        className="sr-only"
        aria-label={localize('com_ui_knowledge_upload')}
        disabled={busy}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (!file || busy) return;
          patch({ notice: false, error: false });
          const data = new FormData();
          data.append('file', file, encodeURIComponent(file.name));
          data.append('file_id', v4());
          data.append('endpoint', EModelEndpoint.agents);
          data.append('message_file', 'true');
          data.append('tool_resource', EToolResources.file_search);
          upload.mutate(data);
        }}
      />
      {busy && (
        <p role="status" className="flex items-center gap-2 text-sm">
          <Spinner size={16} />
          {localize('com_ui_knowledge_indexing')}
        </p>
      )}
      {ui.notice && (
        <p role="status" className="text-sm">
          {localize('com_ui_knowledge_indexed')}
        </p>
      )}
      {ui.error && (
        <p role="alert" className="text-sm">
          {localize('com_ui_knowledge_import_failed')}
        </p>
      )}
      {files.isLoading && (
        <div role="status" className="flex items-center gap-2 py-8">
          <Spinner size={20} />
          {localize('com_ui_loading')}
        </div>
      )}
      {files.isError && (
        <div role="alert" className="space-y-2">
          <p>{localize('com_dataset_error')}</p>
          <Button variant="outline" onClick={() => void files.refetch()}>
            {localize('com_ui_retry')}
          </Button>
        </div>
      )}
      {!files.isLoading && !files.isError && (
        <div className="border-border-light overflow-hidden rounded-xl border">
          {!visible.length ? (
            <p role="status" className="text-text-secondary p-8 text-center text-sm">
              {localize('com_library_no_documents')}
            </p>
          ) : (
            <ul className="divide-border-light divide-y">
              {visible.map((file) => (
                <li key={file.file_id} className="flex items-center gap-3 px-4 py-3">
                  <FileText aria-hidden="true" className="text-text-secondary size-5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium break-all">{file.filename}</p>
                    <p className="text-text-secondary mt-1 text-xs">{file.type}</p>
                  </div>
                  <span className="text-text-secondary shrink-0 text-xs">
                    {formatFileSize(file.bytes ?? 0)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <details
        open={ui.importing}
        className="border-border-light rounded-lg border p-4"
        onToggle={(event) => patch({ importing: event.currentTarget.open })}
      >
        <summary className="cursor-pointer text-sm font-medium">
          {localize('com_ui_knowledge_sources')}
        </summary>
        <div className="mt-4 space-y-3">
          <p className="text-text-secondary text-xs">{localize('com_library_import_hint')}</p>
          <Button variant="outline" size="sm" asChild>
            <Link to="/ai/datasets/sources">{localize('com_sources_title')}</Link>
          </Button>
          {sources.isLoading && ui.importing && <Spinner size={16} />}
          {sources.isError && (
            <Button variant="outline" onClick={() => void sources.refetch()}>
              {localize('com_ui_knowledge_retry_sources')}
            </Button>
          )}
          {sources.data?.length === 0 && (
            <p className="text-text-secondary text-sm">{localize('com_ui_knowledge_no_sources')}</p>
          )}
          {!!sources.data?.length && (
            <Dropdown
              ariaLabel={localize('com_ui_knowledge_source')}
              variant="field"
              value={ui.sourceId}
              disabled={busy}
              options={[
                { value: '', label: localize('com_ui_knowledge_source') },
                ...sources.data.map((item) => ({ value: item.id, label: item.name })),
              ]}
              onChange={(sourceId) => patch({ sourceId, bucket: '', notice: false, error: false })}
            />
          )}
          {source && (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (busy) return;
                patch({ notice: false, error: false });
                const data = new FormData(event.currentTarget);
                const value: KnowledgeImport = {
                  sourceId: source.id,
                  path: String(data.get('path') ?? '').trim(),
                  filename: String(data.get('filename') ?? '').trim() || undefined,
                  ...(source.kind === 'minio' ? { bucket: ui.bucket || source.buckets[0] } : {}),
                };
                imported.mutate(value);
              }}
            >
              {source.kind === 'minio' && (
                <Dropdown
                  ariaLabel={localize('com_ui_knowledge_bucket')}
                  variant="field"
                  value={ui.bucket || source.buckets[0]}
                  disabled={busy}
                  options={source.buckets}
                  onChange={(bucket) => patch({ bucket })}
                />
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="knowledge-path">
                    {localize(
                      source.kind === 'minio'
                        ? 'com_ui_knowledge_object_key'
                        : 'com_ui_knowledge_api_path',
                    )}
                  </Label>
                  <Input
                    id="knowledge-path"
                    name="path"
                    required
                    maxLength={1024}
                    disabled={busy}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="knowledge-filename">
                    {localize('com_ui_knowledge_filename')}
                  </Label>
                  <Input id="knowledge-filename" name="filename" maxLength={255} disabled={busy} />
                </div>
              </div>
              <Button type="submit" variant="outline" disabled={busy}>
                {localize('com_ui_knowledge_import')}
              </Button>
            </form>
          )}
        </div>
      </details>
    </section>
  );
}

export default function KnowledgePanel() {
  return <Datasets documents={<Documents />} />;
}
