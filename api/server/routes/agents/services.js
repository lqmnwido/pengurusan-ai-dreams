const express = require('express');
const { handlers } = require('../agent-services');
const { configMiddleware, requireTermsAcceptance } = require('~/server/middleware');
const { OpenAIChatCompletionController } = require('~/server/controllers/agents/openai');
const {
  preAuthTenantMiddleware,
  requireRemoteAgentAuth,
  checkRemoteAgentsFeature,
  checkAgentPermission,
} = require('./middleware');
const router = express.Router();
router
  .route(['/:slug', '/:slug/:recordId'])
  .all(
    handlers.match,
    preAuthTenantMiddleware,
    requireRemoteAgentAuth,
    requireTermsAcceptance,
    configMiddleware,
    handlers.enabled,
    checkRemoteAgentsFeature,
    handlers.prepare,
    checkAgentPermission,
    handlers.results,
  )
  .get(OpenAIChatCompletionController)
  .post(OpenAIChatCompletionController);
module.exports = router;
