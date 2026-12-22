import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { generateKeyPairSync } from 'node:crypto';
import {
  createOpenIdPasswordLogin,
  exchangeKeycloakPassword,
  createOpenIdPasswordAuthenticator,
} from './password';

const mockGetSigningKey = jest.fn();
jest.mock('jwks-rsa', () => jest.fn(() => ({ getSigningKey: mockGetSigningKey })));

const path = '/oauth/openid/password';
const clientDomain = 'https://chat.example.com';

function setup(enabled = true) {
  const authenticate = jest.fn();
  const logFailure = jest.fn();
  const app = express();
  app.use(express.urlencoded({ extended: true }));
  app.post(
    path,
    createOpenIdPasswordLogin({ enabled: () => enabled, clientDomain, authenticate, logFailure }),
    (req, res) => {
      res.json(req.user);
    },
  );
  return { authenticate, logFailure, submit: () => request(app).post(path).type('form') };
}

it('passes the authenticated user to the session handler and preserves the password exactly', async () => {
  const { authenticate, submit } = setup();
  const user = { id: 'employee' };
  authenticate.mockResolvedValue(user);
  const result = await submit().send({ username: ' employee ', password: ' test password ' });
  expect(result.status).toBe(200);
  expect(result.body).toEqual(user);
  expect(authenticate).toHaveBeenCalledWith('employee', ' test password ');
});

it('rejects malformed input and does not call the provider when disabled', async () => {
  const enabled = setup();
  expect((await enabled.submit().send({ username: 'employee' })).status).toBe(303);
  expect(enabled.authenticate).not.toHaveBeenCalled();

  const disabled = setup(false);
  expect((await disabled.submit().send({ username: 'employee', password: 'test' })).status).toBe(
    404,
  );
  expect(disabled.authenticate).not.toHaveBeenCalled();
});

it('returns a generic sign-in failure and logs only safe metadata', async () => {
  const { authenticate, logFailure, submit } = setup();
  authenticate.mockRejectedValue(new Error('sensitive provider payload'));
  const result = await submit().send({ username: 'employee', password: 'test' });
  expect(result.status).toBe(303);
  expect(result.headers.location).toBe(`${clientDomain}/login?redirect=false&error=auth_failed`);
  expect(logFailure).toHaveBeenCalledWith({ type: 'Error', stage: 'unknown' });
});

it('reports required account actions on LibreChat without redirecting to Keycloak', async () => {
  const { authenticate, submit } = setup();
  authenticate.mockRejectedValue({
    error: 'invalid_grant',
    error_description: 'Account is not fully set up',
  });
  const result = await submit().send({ username: 'employee', password: 'test' });
  expect(result.status).toBe(303);
  expect(result.headers.location).toBe(
    `${clientDomain}/login?redirect=false&error=auth_account_action_required`,
  );
});

it('returns a stable error when Keycloak rejects the grant', async () => {
  const { authenticate, logFailure, submit } = setup();
  authenticate.mockRejectedValue({
    error: 'invalid_grant',
    error_description: 'Invalid user credentials',
  });
  const result = await submit().send({ username: 'employee', password: 'test' });
  expect(result.status).toBe(303);
  expect(result.headers.location).toBe(
    `${clientDomain}/login?redirect=false&error=auth_invalid_credentials`,
  );
  expect(logFailure).not.toHaveBeenCalled();
});

it('records a safe token-exchange category for an unexpected provider error', async () => {
  const { authenticate, logFailure, submit } = setup();
  authenticate.mockImplementation(
    createOpenIdPasswordAuthenticator(async () => {
      throw Object.assign(new Error('sensitive provider response'), {
        code: 'OAUTH_JWT_CLAIM_COMPARISON_FAILED',
      });
    }, jest.fn()),
  );
  await submit().send({ username: 'employee', password: 'test' });
  expect(logFailure).toHaveBeenCalledWith({
    type: 'Error',
    stage: 'token_exchange',
    failureKind: 'OAUTH_JWT_CLAIM_COMPARISON_FAILED',
  });
});

it('accepts a signed Keycloak direct-grant token with zero auth time and rejects the wrong audience', async () => {
  const issuer = 'https://keycloak.example.com/realms/test';
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  mockGetSigningKey.mockResolvedValue({
    getPublicKey: () => publicKey.export({ type: 'spki', format: 'pem' }),
  });
  const exchange = (audience: string) => {
    const idToken = jwt.sign({ auth_time: 0 }, privateKey, {
      issuer,
      audience,
      algorithm: 'RS256',
      keyid: 'issuer-key',
      subject: 'employee',
      expiresIn: 60,
    });
    return exchangeKeycloakPassword({
      username: 'employee',
      password: 'test password',
      issuer,
      tokenEndpoint: `${issuer}/token`,
      jwksUri: `${issuer}/jwks`,
      clientId: 'test-client',
      scope: 'openid',
      fetchToken: async (_url, options) => {
        expect(options.body.get('grant_type')).toBe('password');
        return Response.json({
          token_type: 'Bearer',
          access_token: 'access-token',
          refresh_token: 'refresh-token',
          id_token: idToken,
          expires_in: 60,
        });
      },
    });
  };
  const tokens = await exchange('test-client');
  expect(tokens.claims()).toMatchObject({ sub: 'employee', auth_time: 0 });
  await expect(exchange('other-client')).rejects.toThrow('jwt audience invalid');
});
