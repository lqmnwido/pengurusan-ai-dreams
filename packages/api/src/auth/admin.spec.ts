import { z } from 'zod';
import express from 'express';
import request from 'supertest';
import { requireSuperAdmin, withConfiguredAdmin } from './admin';

const email = 'owner@example.com';
function setup(
  overrides: Partial<{
    email: string;
    role: string;
    emailVerified: boolean;
    tenantId: string;
  }> = {},
  accountId?: string,
) {
  const promote = jest.fn().mockResolvedValue({ id: 'owner-id', role: 'ADMIN' });
  const app = express();
  const authenticate: express.RequestHandler = (req, _res, next) => {
    Object.assign(req, {
      user: { id: 'owner-id', email, role: 'USER', emailVerified: true, ...overrides },
    });
    next();
  };
  app.get('/', withConfiguredAdmin(authenticate, { email, accountId, promote }), (req, res) => {
    res.json(z.object({ role: z.string(), isSuperAdmin: z.boolean() }).parse(req.user));
  });
  app.post(
    '/manage',
    withConfiguredAdmin(authenticate, { email, accountId, promote }),
    requireSuperAdmin,
    (_req, res) => {
      res.sendStatus(204);
    },
  );
  return { app, promote };
}

it('promotes a verified matching identity using its loaded tenant and role', async () => {
  const { app, promote } = setup({ email: 'Owner@Example.com', tenantId: 'tenant-a' });
  expect((await request(app).get('/')).body).toEqual({ role: 'ADMIN', isSuperAdmin: true });
  expect(promote).toHaveBeenCalledWith({
    userId: 'owner-id',
    email: 'Owner@Example.com',
    expectedRole: 'USER',
    tenantId: 'tenant-a',
  });
});
it.each([{ emailVerified: false }, { email: 'other@example.com' }])(
  'does not elevate an untrusted identity %j',
  async (identity) => {
    const { app, promote } = setup(identity);
    const response = await request(app).get('/?email=owner@example.com&role=ADMIN');
    expect(response.body).toEqual({ role: 'USER', isSuperAdmin: false });
    expect(promote).not.toHaveBeenCalled();
  },
);
it('reuses an existing administrator without another database read or write', async () => {
  const { app, promote } = setup({ role: 'ADMIN' });
  expect((await request(app).get('/')).body).toEqual({ role: 'ADMIN', isSuperAdmin: true });
  expect(promote).not.toHaveBeenCalled();
});
it('preserves authentication rejection before promotion', async () => {
  const promote = jest.fn();
  const app = express();
  app.get(
    '/',
    withConfiguredAdmin(
      (_req, res) => {
        res.sendStatus(401);
      },
      { email, promote },
    ),
  );
  expect((await request(app).get('/')).status).toBe(401);
  expect(promote).not.toHaveBeenCalled();
});
it('does not grant access when the account changes during promotion', async () => {
  const { app, promote } = setup();
  promote.mockResolvedValue(null);
  const response = await request(app).get('/');
  expect(response.status).toBe(409);
  expect(response.body).toEqual({ code: 'ADMIN_AI_ACCOUNT_CHANGED' });
});
it('does not expose operational diagnostics', async () => {
  const { app, promote } = setup();
  promote.mockRejectedValue(new Error('private-database-password'));
  const response = await request(app).get('/');
  expect(response.status).toBe(503);
  expect(response.body).toEqual({ code: 'ADMIN_AI_UNAVAILABLE' });
  expect(response.text).not.toContain('private-database-password');
});
it('defaults to disabled and rejects malformed operator configuration', () => {
  const authenticate = jest.fn();
  expect(withConfiguredAdmin(authenticate, { promote: jest.fn() })).toBe(authenticate);
  expect(() => withConfiguredAdmin(authenticate, { email: 'invalid', promote: jest.fn() })).toThrow(
    'admin_ai',
  );
});

it('restores ADMIN for the explicitly bound account despite an unverified IdP email and Pengguna role', async () => {
  const { app, promote } = setup({ emailVerified: false, role: 'pengguna' }, 'owner-id');
  expect((await request(app).get('/')).body).toEqual({ role: 'ADMIN', isSuperAdmin: true });
  expect(promote).toHaveBeenCalledWith(
    expect.objectContaining({
      userId: 'owner-id',
      expectedRole: 'pengguna',
      allowUnverified: true,
    }),
  );
});
it('does not grant configured access to another account, even with a verified matching email', async () => {
  const { app, promote } = setup({ emailVerified: true }, 'different-id');
  expect((await request(app).get('/')).body).toEqual({ role: 'USER', isSuperAdmin: false });
  expect(promote).not.toHaveBeenCalled();
});

it('reserves user management for the operator-bound administrator', async () => {
  const denied = await request(setup({ role: 'ADMIN', email: 'admin@example.com' }).app)
    .post('/manage?isSuperAdmin=true')
    .expect(403);
  expect(denied.body).toEqual({ code: 'SUPER_ADMIN_REQUIRED' });
  await request(setup({ role: 'ADMIN' }, 'other-id').app)
    .post('/manage')
    .expect(403);
  await request(setup({ role: 'ADMIN' }).app)
    .post('/manage')
    .expect(204);
  await request(setup({ role: 'USER', emailVerified: false }, 'owner-id').app)
    .post('/manage')
    .expect(204);
});
