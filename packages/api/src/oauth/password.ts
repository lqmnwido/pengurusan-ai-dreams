import { z } from 'zod';
import { ErrorTypes } from 'librechat-data-provider';
import type { JwtPayload } from 'jsonwebtoken';
import type { RequestHandler } from 'express';
import type { SafeErrorMetadata } from '../utils/errors';
import { getSafeErrorMetadata } from '../utils/errors';
import { verifyOidcAccessToken } from '../auth/oidc';

const keycloakTokens = z.object({
  token_type: z.string().regex(/^bearer$/i),
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  id_token: z.string().min(1),
  expires_in: z.number().nonnegative().optional(),
});

const keycloakGrantError = z.object({
  error: z.string(),
  error_description: z.string().optional(),
});

interface KeycloakPasswordTokens {
  token_type: string;
  access_token: string;
  refresh_token: string;
  id_token: string;
  expires_in?: number;
  claims: () => JwtPayload;
}

export async function exchangeKeycloakPassword({
  username,
  password,
  issuer,
  tokenEndpoint,
  jwksUri,
  clientId,
  clientSecret,
  scope,
  fetchToken,
}: {
  username: string;
  password: string;
  issuer: string;
  tokenEndpoint: string;
  jwksUri: string;
  clientId: string;
  clientSecret?: string;
  scope: string;
  fetchToken: (
    url: string,
    options: { method: 'POST'; body: URLSearchParams; signal: AbortSignal; redirect: 'error' },
  ) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;
}): Promise<KeycloakPasswordTokens> {
  if (new URL(tokenEndpoint).protocol !== 'https:') {
    throw new Error('Keycloak password grant requires an HTTPS token endpoint');
  }
  const body = new URLSearchParams({
    grant_type: 'password',
    client_id: clientId,
    username,
    password,
    scope,
  });
  if (clientSecret) {
    body.set('client_secret', clientSecret);
  }
  const response = await fetchToken(tokenEndpoint, {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
  });
  const payload: unknown = await response.json();
  if (!response.ok) {
    const failure = keycloakGrantError.safeParse(payload);
    throw Object.assign(
      new Error('Keycloak token request failed'),
      { status: response.status },
      failure.data,
    );
  }
  const parsed = keycloakTokens.safeParse(payload);
  if (!parsed.success) {
    throw new PasswordLoginFailure('token_response');
  }

  // Direct Access Grant can return auth_time=0. It does not attest to a browser login time.
  // Verify the original signed ID token without using that optional claim.
  const tokens = parsed.data;
  const claims = await verifyOidcAccessToken(tokens.id_token, {
    issuer,
    audience: clientId,
    jwksUri,
  });
  if (
    typeof claims.sub !== 'string' ||
    !claims.sub ||
    typeof claims.exp !== 'number' ||
    typeof claims.iat !== 'number' ||
    (claims.azp != null && claims.azp !== clientId) ||
    (Array.isArray(claims.aud) && claims.aud.length > 1 && claims.azp !== clientId)
  ) {
    throw new PasswordLoginFailure('token_response');
  }
  return { ...tokens, claims: () => claims };
}

class PasswordLoginFailure extends Error {
  constructor(
    readonly stage: 'token_exchange' | 'token_response' | 'account_setup',
    cause?: unknown,
  ) {
    super(stage, { cause });
  }
}

const diagnosticCodes = new Set([
  'invalid_client',
  'invalid_grant',
  'invalid_request',
  'invalid_scope',
  'unauthorized_client',
  'unsupported_grant_type',
  'OAUTH_INVALID_RESPONSE',
  'OAUTH_JWT_CLAIM_COMPARISON_FAILED',
  'OAUTH_JWT_TIMESTAMP_CHECK_FAILED',
  'OAUTH_RESPONSE_IS_NOT_CONFORM',
  'OAUTH_RESPONSE_IS_NOT_JSON',
  'OAUTH_UNSUPPORTED_OPERATION',
]);

type PasswordLoginDiagnostic = SafeErrorMetadata & {
  stage: PasswordLoginFailure['stage'] | 'unknown';
  failureKind?: string;
  responseIssue?: 'zero_auth_time' | 'invalid_token_fields' | 'invalid_id_token_claims';
};

export function createOpenIdPasswordAuthenticator<
  Tokens extends { claims: () => { sub?: string } | undefined; refresh_token?: string },
>(
  exchange: (username: string, password: string) => Promise<Tokens>,
  accept: (tokens: Tokens) => Promise<Express.User>,
) {
  return async (username: string, password: string): Promise<Express.User> => {
    const tokens = await exchange(username, password).catch((error: unknown) => {
      if (error instanceof PasswordLoginFailure) {
        throw error;
      }
      throw new PasswordLoginFailure('token_exchange', error);
    });
    if (!tokens.claims()?.sub || !tokens.refresh_token) {
      throw new PasswordLoginFailure('token_response');
    }
    return accept(tokens).catch((error: unknown) => {
      throw new PasswordLoginFailure('account_setup', error);
    });
  };
}

export function createOpenIdPasswordLogin({
  enabled,
  clientDomain,
  authenticate,
  logFailure,
}: {
  enabled: () => boolean;
  clientDomain: string;
  authenticate: (username: string, password: string) => Promise<Express.User>;
  logFailure: (metadata: PasswordLoginDiagnostic) => void;
}): RequestHandler {
  return async (req, res, next) => {
    if (!enabled()) {
      res.sendStatus(404);
      return;
    }

    const fail = (code = ErrorTypes.AUTH_FAILED) =>
      res.redirect(303, `${clientDomain}/login?redirect=false&error=${code}`);

    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = req.body?.password;
    if (
      !username ||
      username.length > 256 ||
      typeof password !== 'string' ||
      !password ||
      password.length > 4096
    ) {
      fail();
      return;
    }

    try {
      req.user = await authenticate(username, password);
    } catch (error) {
      const cause = error instanceof PasswordLoginFailure ? error.cause : error;
      const providerError = cause as {
        error?: string;
        error_description?: string;
        code?: string;
        cause?: { claims?: { auth_time?: unknown }; body?: object };
      } | null;
      if (
        providerError?.error === 'invalid_grant' &&
        /^account is not fully set up\.?$/i.test(providerError.error_description ?? '')
      ) {
        fail(ErrorTypes.AUTH_ACCOUNT_ACTION_REQUIRED);
        return;
      }
      if (providerError?.error === 'invalid_grant') {
        fail(ErrorTypes.AUTH_INVALID_CREDENTIALS);
        return;
      }
      const code = providerError?.error ?? providerError?.code;
      const invalidResponse = code === 'OAUTH_INVALID_RESPONSE' ? providerError?.cause : undefined;
      let responseIssue: PasswordLoginDiagnostic['responseIssue'];
      if (invalidResponse?.claims) {
        responseIssue =
          invalidResponse.claims.auth_time === 0 ? 'zero_auth_time' : 'invalid_id_token_claims';
      } else if (invalidResponse?.body) {
        responseIssue = 'invalid_token_fields';
      }
      logFailure({
        ...getSafeErrorMetadata(cause ?? error),
        stage: error instanceof PasswordLoginFailure ? error.stage : 'unknown',
        ...(code && diagnosticCodes.has(code) ? { failureKind: code } : {}),
        ...(responseIssue ? { responseIssue } : {}),
      });
      fail();
      return;
    }

    next();
  };
}
