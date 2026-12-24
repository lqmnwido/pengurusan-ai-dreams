import { apiBaseUrl, getApiServicePath } from 'librechat-data-provider';

export function endpoint(slug: string): string {
  return new URL(apiBaseUrl() + getApiServicePath(slug), window.location.origin).href;
}
