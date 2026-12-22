const express = require('express');
const { createAdminActivityHandler } = require('@librechat/api');
const { requireJwtAuth } = require('~/server/middleware');
const { getAppConfig } = require('~/server/services/Config/app');
const db = require('~/models');

const router = express.Router();
const activity = createAdminActivityHandler(db, db.recordAuditEntry, getAppConfig);

router.use(requireJwtAuth);
router.get('/users', activity);
router.get('/users/:userId', activity);
router.get('/users/:userId/conversations/:conversationId', activity);

module.exports = router;
