const express = require('express');
const { requireSuperAdmin, createAdminRolesHandlers } = require('@librechat/api');
const { SystemCapabilities } = require('@librechat/data-schemas');
const { requireCapability } = require('~/server/middleware/roles/capabilities');
const { invalidateConfigCaches } = require('~/server/services/Config');
const { requireJwtAuth } = require('~/server/middleware');
const db = require('~/models');

const router = express.Router();

const requireAdminAccess = requireCapability(SystemCapabilities.ACCESS_ADMIN);
const requireReadRoles = requireCapability(SystemCapabilities.READ_ROLES);
const requireManageRoles = requireCapability(SystemCapabilities.MANAGE_ROLES);

const handlers = createAdminRolesHandlers({
  configuredAdminEmail: process.env.admin_ai,
  configuredAdminUserId: process.env.admin_ai_user_id,
  listRoles: db.listRoles,
  countRoles: db.countRoles,
  getRoleByName: db.getPartitionRole,
  createRoleByName: db.createRoleByName,
  updateRoleByName: db.updateRoleByName,
  updateAccessPermissions: db.updateAccessPermissions,
  deleteRoleByName: db.deleteRoleByName,
  findUser: db.findUser,
  updateUser: db.updateUser,
  updateUsersByRole: db.updateUsersByRole,
  findUserIdsByRole: db.findUserIdsByRole,
  updateUsersRoleByIds: db.updateUsersRoleByIds,
  listUsersByRole: db.listUsersByRole,
  countUsersByRole: db.countUsersByRole,
  deleteConfig: db.deleteConfig,
  deleteAclEntries: db.deletePrincipalAclEntries,
  deleteGrantsForPrincipal: db.deleteGrantsForPrincipal,
  restoreConfig: db.restoreConfig,
  findConfigByPrincipal: db.findConfigByPrincipal,
  findGrantsForPrincipal: db.findGrantsForPrincipal,
  renameConfigPrincipal: db.renameConfigPrincipal,
  moveGrantsToPrincipal: db.moveGrantsToPrincipal,
  restoreMovedGrants: db.restoreMovedGrants,
  moveAclEntriesToPrincipal: db.moveAclEntriesToPrincipal,
  invalidateConfigCaches,
  recordAuditEntry: db.recordAuditEntry,
  auditFailClosed: process.env.AUDIT_LOG_FAIL_CLOSED === 'true',
  invalidatePromptGroupAccessContext: db.invalidatePromptGroupAccessContext,
});

router.use(requireJwtAuth, requireAdminAccess);

router.get('/', requireReadRoles, handlers.listRoles);
router.post('/', requireSuperAdmin, requireManageRoles, handlers.createRole);
router.get('/:name', requireReadRoles, handlers.getRole);
router.patch('/:name', requireSuperAdmin, requireManageRoles, handlers.updateRole);
router.delete('/:name', requireSuperAdmin, requireManageRoles, handlers.deleteRole);
router.patch(
  '/:name/permissions',
  requireSuperAdmin,
  requireManageRoles,
  handlers.updateRolePermissions,
);
router.get('/:name/members', requireSuperAdmin, requireReadRoles, handlers.getRoleMembers);
router.post('/:name/members', requireSuperAdmin, requireManageRoles, handlers.addRoleMember);
router.delete(
  '/:name/members/:userId',
  requireSuperAdmin,
  requireManageRoles,
  handlers.removeRoleMember,
);

module.exports = router;
