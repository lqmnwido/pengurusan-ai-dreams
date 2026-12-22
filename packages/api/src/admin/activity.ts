import { logger } from '@librechat/data-schemas';
import { SystemRoles } from 'librechat-data-provider';
import type { ActivityMethods, AppConfig } from '@librechat/data-schemas';
import type { Response } from 'express';
import type { GetAppConfigOptions } from '~/app/service';
import type { ServerRequest } from '~/types/http';
import type { RecordAuditEntry } from './audit';
import { getAppConfigOptionsFromUser } from '~/app/service';
import { getSafeErrorMetadata } from '~/utils/errors';
import { createAdminAuditEmitter } from './audit';

function validDate(value: ServerRequest['query'][string]): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().startsWith(value)
  );
}

export function createAdminActivityHandler(
  methods: ActivityMethods,
  recordAuditEntry: RecordAuditEntry,
  getAppConfig: (options: GetAppConfigOptions) => Promise<AppConfig>,
): (req: ServerRequest, res: Response) => Promise<Response> {
  const audit = createAdminAuditEmitter({
    recordAuditEntry,
    failClosed: true,
    logPrefix: '[adminActivity]',
  });

  return async function activity(req: ServerRequest, res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.user?.role !== SystemRoles.ADMIN) {
      return res.status(403).json({ code: 'forbidden' });
    }

    const { userId, conversationId } = req.params as { userId?: string; conversationId?: string };
    const page = req.query.page ?? '0';
    if (
      typeof page !== 'string' ||
      !/^\d{1,5}$/.test(page) ||
      (userId && !/^[a-f0-9]{24}$/i.test(userId)) ||
      (conversationId && conversationId.length > 128)
    ) {
      return res.status(400).json({ code: 'invalid_request' });
    }

    const tenantId = req.user.tenantId ?? null;
    const pageIndex = Number(page);
    try {
      const config =
        req.config ??
        (await getAppConfig({ ...getAppConfigOptionsFromUser(req.user), failClosed: true }));
      if (config?.config?.userActivity?.enabled !== true) {
        return res.status(404).json({ code: 'not_found' });
      }
      let data;
      let view = 'users';
      const { from, to } = req.query;
      if (from !== undefined || to !== undefined) {
        const maxDays = config.config.userActivity.maxDashboardDays ?? 366;
        if (
          userId ||
          !validDate(from) ||
          !validDate(to) ||
          from > to ||
          Date.parse(to) - Date.parse(from) >= maxDays * 86400000
        ) {
          return res.status(400).json({ code: 'invalid_request' });
        }
        view = 'dashboard';
        data = await methods.getActivityDashboard(tenantId, pageIndex, { from, to });
      } else if (userId && conversationId) {
        view = 'conversation';
        data = await methods.listActivityMessages(tenantId, userId, conversationId, pageIndex);
      } else if (userId) {
        view = 'overview';
        data = await methods.getActivityOverview(tenantId, userId, pageIndex);
      } else {
        data = await methods.listActivityUsers(tenantId, pageIndex);
      }
      if (!data) {
        return res.status(404).json({ code: 'not_found' });
      }
      await audit(req, {
        action: 'user_activity.read',
        outcome: 'success',
        severity: 'info',
        target: userId ? { type: 'user', id: userId } : { type: 'user' },
        metadata: userId ? { view, ...(conversationId ? { conversationId } : {}) } : { view },
      });
      return res.json(data);
    } catch (error) {
      logger.error('[adminActivity] Unable to load activity', getSafeErrorMetadata(error));
      return res.status(500).json({ code: 'activity_unavailable' });
    }
  };
}
