import { useRef, useState } from 'react';
import { v4 } from 'uuid';
import { Button, Input, Spinner } from '@librechat/client';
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
import { useGetFiles, useUploadFileMutation } from '~/data-provider';
import { invalidateRecentFiles } from '~/utils/files';
import Datasets from '~/components/AI/Datasets';
import { useLocalize } from '~/hooks';

function DocumentLibrary() {
  const localize = useLocalize();
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [sourceId, setSourceId] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const files = useGetFiles<TFile[]>({
    select: (uploaded) =>
      uploaded.filter((file) => file.embedded && file.context === FileContext.message_attachment),
  });
  const sources = useQuery([QueryKeys.knowledgeSources], dataService.getKnowledgeSources);
  const source = sources.data?.find(({ id }) => id === sourceId);
  const onSuccess = () => setStatus(localize('com_ui_knowledge_indexed'));
  const onError = () => setError(localize('com_ui_knowledge_import_failed'));
  const upload = useUploadFileMutation({ onSuccess, onError });
  const importFile = useMutation([MutationKeys.knowledgeImport], dataService.importKnowledgeFile, {
    onSuccess: () => {
      void queryClient.invalidateQueries([QueryKeys.files]);
      invalidateRecentFiles(queryClient);
      onSuccess();
    },
    onError,
  });
  const pending = upload.isLoading || importFile.isLoading;

  const resetFeedback = () => {
    setStatus('');
    setError('');
  };

  return (
    <section className="text-text-primary flex h-full min-h-0 flex-col gap-3 overflow-y-auto px-3 py-2">
      <h2 className="text-sm font-semibold">{localize('com_ui_knowledge_base')}</h2>
      <p className="text-text-secondary text-xs">{localize('com_ui_knowledge_description')}</p>
      <input
        ref={input}
        type="file"
        aria-label={localize('com_ui_knowledge_upload')}
        className="hidden"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (!file || pending) {
            return;
          }
          resetFeedback();
          const data = new FormData();
          data.append('file', file, encodeURIComponent(file.name));
          data.append('file_id', v4());
          data.append('endpoint', EModelEndpoint.agents);
          data.append('message_file', 'true');
          data.append('tool_resource', EToolResources.file_search);
          upload.mutate(data);
        }}
      />
      <Button type="button" disabled={pending} onClick={() => input.current?.click()}>
        {localize('com_ui_knowledge_upload')}
      </Button>

      <div className="border-border-light space-y-2 border-t pt-3">
        <h3 className="text-sm font-medium">{localize('com_ui_knowledge_sources')}</h3>
        {sources.isLoading && <Spinner size={16} />}
        {sources.isError && (
          <Button type="button" variant="outline" onClick={() => void sources.refetch()}>
            {localize('com_ui_knowledge_retry_sources')}
          </Button>
        )}
        {sources.data?.length === 0 && (
          <p className="text-text-secondary text-xs">{localize('com_ui_knowledge_no_sources')}</p>
        )}
        {sources.data && sources.data.length > 0 && (
          <select
            aria-label={localize('com_ui_knowledge_source')}
            className="border-border-light bg-surface-primary w-full rounded-md border px-2 py-1.5 text-sm"
            value={sourceId}
            disabled={pending}
            onChange={(event) => {
              resetFeedback();
              setSourceId(event.currentTarget.value);
            }}
          >
            <option value="">{localize('com_ui_knowledge_source')}</option>
            {sources.data.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        )}
        {source && (
          <form
            key={source.id}
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (pending) {
                return;
              }
              resetFeedback();
              const data = new FormData(event.currentTarget);
              const request: KnowledgeImport = {
                sourceId: source.id,
                path: String(data.get('path') ?? '').trim(),
                filename: String(data.get('filename') ?? '').trim() || undefined,
                bucket: source.kind === 'minio' ? String(data.get('bucket') ?? '') : undefined,
              };
              importFile.mutate(request);
            }}
          >
            {source.kind === 'minio' && (
              <select
                aria-label={localize('com_ui_knowledge_bucket')}
                className="border-border-light bg-surface-primary w-full rounded-md border px-2 py-1.5 text-sm"
                name="bucket"
                required
                disabled={pending}
              >
                {source.buckets.map((bucket) => (
                  <option key={bucket} value={bucket}>
                    {bucket}
                  </option>
                ))}
              </select>
            )}
            <label className="block text-xs">
              {localize(
                source.kind === 'minio'
                  ? 'com_ui_knowledge_object_key'
                  : 'com_ui_knowledge_api_path',
              )}
              <Input name="path" required maxLength={1024} disabled={pending} />
            </label>
            <label className="block text-xs">
              {localize('com_ui_knowledge_filename')}
              <Input name="filename" maxLength={255} disabled={pending} />
            </label>
            <Button type="submit" variant="outline" className="w-full" disabled={pending}>
              {localize('com_ui_knowledge_import')}
            </Button>
          </form>
        )}
      </div>

      {pending && (
        <p role="status" className="text-text-secondary flex items-center gap-2 text-xs">
          <Spinner size={14} className="shrink-0" />
          {localize('com_ui_knowledge_indexing')}
        </p>
      )}
      {status && (
        <p role="status" className="text-xs">
          {status}
        </p>
      )}
      {error && (
        <p role="alert" className="text-text-destructive text-xs">
          {error}
        </p>
      )}

      <div className="border-border-light space-y-2 border-t pt-3">
        <h3 className="text-sm font-medium">{localize('com_ui_knowledge_documents')}</h3>
        {files.isLoading && <Spinner size={16} />}
        {files.isError && (
          <Button type="button" variant="outline" onClick={() => void files.refetch()}>
            {localize('com_ui_knowledge_retry_documents')}
          </Button>
        )}
        {files.data?.length === 0 && (
          <p className="text-text-secondary text-xs">{localize('com_ui_knowledge_no_documents')}</p>
        )}
        {files.data && files.data.length > 0 && (
          <ul className="text-text-secondary space-y-1 text-xs break-words">
            {files.data.map((file) => (
              <li key={file.file_id}>{file.filename}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export default function KnowledgePanel() {
  return (
    <div className="space-y-6 p-4">
      <Datasets />
      <DocumentLibrary />
    </div>
  );
}
