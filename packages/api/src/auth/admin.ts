import { z } from 'zod';
import { logger } from '@librechat/data-schemas';
import { SystemRoles } from 'librechat-data-provider';
import type { RequestHandler } from 'express';
import { getSafeErrorMetadata } from '~/utils/errors';

export interface ConfiguredAdminIdentity {
  userId: string;
  email: string;
  expectedRole: string;
  allowUnverified?: boolean;
  tenantId?: string;
}

const identitySchema = z.object({
  id: z.string().min(1),
  email: z.string().email(),
  emailVerified: z.boolean().optional(),
  role: z.string().optional(),
  tenantId: z.string().nullish(),
});

export function isConfiguredAdmin(
  user: { id?: string; email?: string; emailVerified?: boolean },
  email?: string,
  accountId?: string,
): boolean {
  const configuredId = accountId?.trim();
  return (
    !!email?.trim() &&
    (configuredId ? user.id === configuredId : user.emailVerified === true) &&
    user.email?.trim().toLowerCase() === email.trim().toLowerCase()
  );
}

/** Runs after authentication and tenant/2FA gates, reusing the authenticated user document. */
export function withConfiguredAdmin(
  authenticate: RequestHandler,
  deps: {
    email?: string;
    accountId?: string;
    promote: (identity: ConfiguredAdminIdentity) => Promise<{ id: string; role: string } | null>;
  },
): RequestHandler {
  const email = deps.email?.trim();
  if (!email) return authenticate;
  if (!z.string().email().safeParse(email).success) {
    throw new Error('admin_ai must contain a valid email address');
  }
  return (req, res, next) =>
    authenticate(req, res, (error?: unknown) => {
      if (error) return next(error);
      const account = req.user;
      if (!account) return next();
      Object.assign(account, { isSuperAdmin: false });
      const identity = identitySchema.safeParse(account);
      if (!identity.success || !isConfiguredAdmin(identity.data, email, deps.accountId))
        return next();
      const user = identity.data;
      if (user.role === SystemRoles.ADMIN) {
        Object.assign(account, { isSuperAdmin: true });
        return next();
      }
      void deps
        .promote({
          userId: user.id,
          email: user.email,
          expectedRole: user.role ?? SystemRoles.USER,
          tenantId: user.tenantId ?? undefined,
          ...(user.emailVerified !== true ? { allowUnverified: true } : {}),
        })
        .then((updated) => {
          if (!updated || updated.id !== user.id || updated.role !== SystemRoles.ADMIN) {
            res.status(409).json({ code: 'ADMIN_AI_ACCOUNT_CHANGED' });
            return;
          }
          Object.assign(account, { role: updated.role, isSuperAdmin: true });
          next();
        })
        .catch((failure: unknown) => {
          logger.error('[admin_ai] Promotion failed', getSafeErrorMetadata(failure));
          res.status(503).json({ code: 'ADMIN_AI_UNAVAILABLE' });
        });
    });
}

/** Only the authenticated, operator-bound ADMIN may manage accounts and their privileges. */
export const requireSuperAdmin: RequestHandler = (req, res, next) => {
  if (
    !req.user ||
    !('role' in req.user) ||
    req.user.role !== SystemRoles.ADMIN ||
    !('isSuperAdmin' in req.user) ||
    req.user.isSuperAdmin !== true
  ) {
    res.status(403).json({ code: 'SUPER_ADMIN_REQUIRED' });
    return;
  }
  next();
};
