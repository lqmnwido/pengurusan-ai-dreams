import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Database } from 'lucide-react';
import { Button, Spinner } from '@librechat/client';
import { Link, useSearchParams } from 'react-router-dom';
import { dataService, QueryKeys } from 'librechat-data-provider';
import Heading from './workspace/Heading';
import Bucket from './sources/Bucket';
import { useLocalize } from '~/hooks';

export default function Sources() {
  const localize = useLocalize();
  const [params, setParams] = useSearchParams();
  const sources = useQuery([QueryKeys.knowledgeSources], dataService.getKnowledgeSources);
  const selectedId = params.get('source');
  const bucket = params.get('bucket');
  const source = sources.data?.find(({ id }) => id === selectedId);

  if (sources.isLoading)
    return (
      <div role="status" className="flex items-center gap-2">
        <Spinner size={20} />
        {localize('com_ui_loading')}
      </div>
    );
  if (sources.isError)
    return (
      <div role="alert" className="space-y-3">
        <p>{localize('com_sources_list_error')}</p>
        <Button variant="outline" onClick={() => void sources.refetch()}>
          {localize('com_ui_retry')}
        </Button>
      </div>
    );
  if (selectedId || bucket) {
    if (source?.kind === 'minio' && bucket && source.buckets.includes(bucket))
      return <Bucket key={`${source.id}:${bucket}`} source={source} bucket={bucket} />;
    return (
      <div role="alert" className="space-y-3">
        <p>{localize('com_sources_not_found')}</p>
        <Button variant="outline" asChild>
          <Link to="/ai/datasets/sources">{localize('com_sources_back')}</Link>
        </Button>
      </div>
    );
  }
  return (
    <section className="space-y-5">
      <Heading
        title={localize('com_sources_title')}
        description={localize('com_sources_description')}
      >
        <Button asChild variant="outline" size="sm">
          <Link to="/ai/datasets/documents">{localize('com_library_title')}</Link>
        </Button>
      </Heading>
      {!sources.data?.length && (
        <p
          role="status"
          className="border-border-light text-text-secondary rounded-xl border p-8 text-center"
        >
          {localize('com_ui_knowledge_no_sources')}
        </p>
      )}
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {sources.data?.flatMap((item) =>
          item.kind === 'minio'
            ? item.buckets.map((name) => (
                <li
                  key={`${item.id}:${name}`}
                  className="border-border-light overflow-hidden rounded-2xl border"
                >
                  <Button
                    type="button"
                    variant="card"
                    size="tile"
                    className="h-full w-full min-w-0"
                    onClick={() =>
                      setParams(new URLSearchParams({ source: item.id, bucket: name }))
                    }
                  >
                    <span className="flex w-full flex-col items-start gap-4">
                      <span className="flex w-full items-center justify-between gap-3">
                        <span className="bg-surface-secondary rounded-lg p-2.5">
                          <Database className="size-5" aria-hidden="true" />
                        </span>
                        <ArrowRight className="text-text-secondary size-4" aria-hidden="true" />
                      </span>
                      <span className="w-full min-w-0">
                        <span className="block text-base font-semibold break-all">{name}</span>
                        <span className="text-text-secondary mt-1 block text-sm">{item.name}</span>
                      </span>
                      <span className="text-text-secondary text-xs">
                        {localize('com_sources_browse')}
                      </span>
                    </span>
                  </Button>
                </li>
              ))
            : [
                <li key={item.id} className="border-border-light space-y-3 rounded-xl border p-5">
                  <h3 className="font-semibold">{item.name}</h3>
                  <p className="text-text-secondary text-sm">{localize('com_sources_api_hint')}</p>
                  <Button variant="outline" size="sm" asChild>
                    <Link
                      to={`/ai/datasets/documents?${new URLSearchParams({ view: 'files', importSource: item.id })}`}
                    >
                      {localize('com_ui_knowledge_import')}
                    </Link>
                  </Button>
                </li>,
              ],
        )}
      </ul>
    </section>
  );
}
