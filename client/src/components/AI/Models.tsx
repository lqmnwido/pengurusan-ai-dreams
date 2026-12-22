import { Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { lazyWithRecovery } from '~/lib/assets/lazy';
import Playground from './Playground';
import Catalog from './Catalog';

const Providers = lazyWithRecovery(() => import('./Providers'));

export default function Models({ testing = false }: { testing?: boolean }) {
  const [params] = useSearchParams();
  if (testing) {
    const endpoint = params.get('endpoint');
    const model = params.get('model');
    return endpoint && model ? (
      <Playground key={JSON.stringify([endpoint, model])} endpoint={endpoint} model={model} />
    ) : (
      <Catalog />
    );
  }
  return (
    <div className="mx-auto w-full max-w-7xl">
      <Suspense fallback={null}>
        <Providers />
      </Suspense>
    </div>
  );
}
