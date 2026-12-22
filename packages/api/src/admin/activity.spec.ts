import type { Response } from 'express';
import type { ServerRequest } from '~/types/http';
import { createAdminActivityHandler } from './activity';

function setup(role: string, userId?: string, conversationId?: string, enabled = true) {
  const methods = {
    getActivityDashboard: jest.fn().mockResolvedValue({ users: 1 }),
    listActivityUsers: jest.fn().mockResolvedValue({ items: [], hasMore: false }),
    getActivityOverview: jest.fn().mockResolvedValue(null),
    listActivityMessages: jest.fn().mockResolvedValue({ items: [], hasMore: false }),
  };
  const audit = jest.fn().mockResolvedValue(undefined);
  const req = {
    user: { id: 'admin', role, tenantId: 'tenant-a' },
    params: { userId, conversationId },
    config: { config: { userActivity: { enabled } } },
    query: { page: '2' },
    headers: {},
  } as unknown as ServerRequest;
  const res = {
    setHeader: jest.fn(),
    status: jest.fn().mockReturnThis(),
    json: jest.fn(),
  };
  return {
    req,
    methods,
    audit,
    res,
    run: () =>
      createAdminActivityHandler(methods, audit, jest.fn())(req, res as unknown as Response),
  };
}

describe('admin activity', () => {
  const ownerId = 'a'.repeat(24);

  it('validates dashboard dates and scopes statistics to the admin tenant', async () => {
    const { req, methods, run, res } = setup('ADMIN');
    req.query = { from: '2026-02-30', to: '2026-03-01' };
    await run();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(methods.getActivityDashboard).not.toHaveBeenCalled();
    req.query = { from: '2026-02-28', to: '2026-03-01' };
    await run();
    expect(methods.getActivityDashboard).toHaveBeenCalledWith('tenant-a', 0, req.query);
  });

  it('rejects non-admin users before reading activity', async () => {
    const { methods, audit, res, run } = setup('USER', ownerId, 'chat');
    await run();
    expect(res.status).toHaveBeenCalledWith(403);
    expect(methods.listActivityMessages).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });

  it('rejects reads when the module is disabled', async () => {
    const { methods, res, run } = setup('ADMIN', ownerId, 'chat', false);
    await run();
    expect(res.status).toHaveBeenCalledWith(404);
    expect(methods.listActivityMessages).not.toHaveBeenCalled();
  });

  it('scopes transcript reads to the caller tenant and audits them before returning', async () => {
    const { methods, audit, res, run } = setup('ADMIN', ownerId, 'chat');
    await run();
    expect(methods.listActivityMessages).toHaveBeenCalledWith('tenant-a', ownerId, 'chat', 2);
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'user_activity.read', tenantId: 'tenant-a' }),
      { failClosed: true },
    );
    expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(res.json).toHaveBeenCalledWith({ items: [], hasMore: false });
  });

  it('returns a generic failure when a transcript read cannot be audited', async () => {
    const { audit, res, run } = setup('ADMIN', ownerId, 'chat');
    audit.mockRejectedValue(new Error('private detail'));
    await run();
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ code: 'activity_unavailable' });
  });

  it('returns 404 for users outside the caller scope', async () => {
    const { res, run } = setup('ADMIN', ownerId);
    await run();
    expect(res.status).toHaveBeenCalledWith(404);
  });
});
