const express = require('express');
const mongoose = require('mongoose');
const { createApiServiceMethods } = require('@librechat/data-schemas');
const { createApiServiceHandlers, generateCheckAccess } = require('@librechat/api');
const {
  PermissionTypes,
  Permissions,
  PermissionBits,
  ResourceType,
} = require('librechat-data-provider');
const { requireJwtAuth, configMiddleware } = require('~/server/middleware');
const { checkPermission } = require('~/server/services/PermissionService');
const db = require('~/models');

const storage = createApiServiceMethods(mongoose);
const handlers = createApiServiceHandlers({
  storage,
  checkAgentPermission: ({ userId, role, resourceId }) =>
    checkPermission({
      userId,
      role,
      resourceId,
      resourceType: ResourceType.AGENT,
      requiredPermission: PermissionBits.VIEW,
    }),
});
const router = express.Router();
router.use(requireJwtAuth, configMiddleware, handlers.enabled);
router.use(
  generateCheckAccess({
    permissionType: PermissionTypes.AGENTS,
    permissions: [Permissions.USE, Permissions.CREATE],
    getRoleByName: db.getRoleByName,
  }),
);
router.get('/', handlers.list);
router.put('/:id', handlers.save);
router.delete('/:id', handlers.remove);
router.post('/:id/publish', handlers.publish);
router.post('/:id/unpublish', handlers.publish);
module.exports = { router, handlers };
