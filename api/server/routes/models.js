const express = require('express');
const mongoose = require('mongoose');
const { createAiManagementStorage, createPipelineStorage } = require('@librechat/data-schemas');
const {
  createPlaygroundHandler,
  createPipelineRouter,
  createDatasetRouter,
  createSavedTestRouter,
  playgroundLimiters,
  generateCheckAccess,
} = require('@librechat/api');
const { modelController, getRequestModelsConfig } = require('~/server/controllers/ModelController');
const { strictConfigMiddleware } = require('~/server/middleware/config/app');
const {
  requireJwtAuth,
  canAccessAgentResource,
  requireTermsAcceptance,
  checkBan,
  messageIpLimiter,
  messageUserLimiter,
} = require('~/server/middleware');

const { PermissionBits, Permissions, PermissionTypes } = require('librechat-data-provider');
const { getAgent, getRoleByName } = require('~/models');
const {
  getLinkedInstructionsResolver,
} = require('~/server/services/Endpoints/agents/linkedInstructions');

const router = express.Router();
const testAccess = [
  requireJwtAuth,
  checkBan,
  requireTermsAcceptance,
  strictConfigMiddleware,
  ...playgroundLimiters(process.env, messageIpLimiter, messageUserLimiter),
];
const testDeps = {
  getRequestModelsConfig,
  fetchImpl: globalThis.fetch,
  moderation: process.env.OPENAI_MODERATION,
  checkBalance: process.env.CHECK_BALANCE,
};

const managementStorage = createAiManagementStorage(mongoose);
router.use(
  '/datasets',
  ...testAccess,
  generateCheckAccess({
    permissionType: PermissionTypes.FILE_SEARCH,
    permissions: [Permissions.USE],
    getRoleByName,
  }),
  createDatasetRouter(managementStorage),
);
router.use(
  '/pipelines',
  ...testAccess,
  generateCheckAccess({
    permissionType: PermissionTypes.AGENTS,
    permissions: [Permissions.USE],
    getRoleByName,
  }),
  createPipelineRouter(createPipelineStorage(mongoose)),
);
router.use('/tests', ...testAccess, createSavedTestRouter(managementStorage));
router.get('/', requireJwtAuth, modelController);
router.post('/test', ...testAccess, createPlaygroundHandler(testDeps));
router.post(
  '/test/agents/:id',
  ...testAccess,
  generateCheckAccess({
    permissionType: PermissionTypes.AGENTS,
    permissions: [Permissions.USE],
    getRoleByName,
  }),
  canAccessAgentResource({ requiredPermission: PermissionBits.VIEW }),
  createPlaygroundHandler({
    ...testDeps,
    agents: { getAgent, resolveLinkedInstructions: getLinkedInstructionsResolver() },
  }),
);

module.exports = router;
