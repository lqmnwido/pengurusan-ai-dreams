import { useQueries } from '@tanstack/react-query';
import { dataService, QueryKeys } from 'librechat-data-provider';
import type { ModelMetadataResponse, ModelMetadataRequest } from 'librechat-data-provider';
import type { UseQueryOptions } from '@tanstack/react-query';

export default function useMetadata(
  userId: string | undefined,
  requests: ModelMetadataRequest[],
  revision?: string,
) {
  return useQueries<UseQueryOptions<ModelMetadataResponse>[]>({
    queries: requests.map((request) => ({
      queryKey: [QueryKeys.modelMetadata, userId, request.connection, revision, request.models],
      queryFn: () => dataService.detectModelMetadata(request),
      enabled: !!userId,
      retry: false,
      staleTime: Infinity,
      cacheTime: 0,
    })),
  });
}
