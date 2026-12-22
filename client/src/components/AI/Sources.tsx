import { useQuery } from '@tanstack/react-query';
import { Button, Spinner } from '@librechat/client';
import { dataService, QueryKeys } from 'librechat-data-provider';
import { useLocalize } from '~/hooks';

export default function Sources() {
  const localize = useLocalize();
  const sources = useQuery([QueryKeys.knowledgeSources], dataService.getKnowledgeSources);

  if (sources.isLoading) {
    return (
      <div role="status">
        <Spinner size={20} />
        <span>{localize('com_ui_loading')}</span>
      </div>
    );
  }
  if (sources.isError) {
    return (
      <div role="alert" className="space-y-3">
        <p>{localize('com_ui_knowledge_import_failed')}</p>
        <Button variant="outline" onClick={() => void sources.refetch()}>
          {localize('com_ui_retry')}
        </Button>
      </div>
    );
  }

  return (
    <section className="space-y-4">
      <p className="text-text-secondary text-sm">{localize('com_ai_sources_description')}</p>
      {!sources.data?.length && <p role="status">{localize('com_ui_knowledge_no_sources')}</p>}
      <ul className="space-y-3">
        {sources.data?.map((source) => (
          <li key={source.id} className="border-border-light rounded-lg border p-4">
            <h3 className="font-medium">{source.name}</h3>
            <p className="text-text-secondary text-sm">{source.kind}</p>
            {source.kind === 'minio' && (
              <ul className="mt-2 flex flex-wrap gap-2">
                {source.buckets.map((bucket) => (
                  <li key={bucket} className="bg-surface-secondary rounded-md px-2 py-1 text-sm">
                    {bucket}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
