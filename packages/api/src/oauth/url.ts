/** Join the public API domain and callback path without a duplicate slash. */
export function getOAuthCallbackUrl(baseUrl: string, callbackPath: string): string {
  return `${baseUrl.replace(/\/+$/, '')}${callbackPath}`;
}

/** Select a configured Keycloak identity provider when starting an OpenID login. */
export function setOpenIdProviderHint(
  params: URLSearchParams,
  providerHint?: string,
  useKeycloakLogin = false,
): void {
  const provider = providerHint?.trim();
  if (provider) {
    params.set('kc_idp_hint', useKeycloakLogin ? '' : provider);
  }
}
