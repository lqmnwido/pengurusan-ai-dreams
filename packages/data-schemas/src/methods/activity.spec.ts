import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createTransactionModel } from '~/models/transaction';
import { createConversationModel } from '~/models/convo';
import { createMessageModel } from '~/models/message';
import { createActivityMethods } from './activity';
import { createUserModel } from '~/models/user';

let mongo: MongoMemoryServer;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

it('returns only retained chat text and recorded usage for the selected tenant and user', async () => {
  const users = createUserModel(mongoose);
  const conversations = createConversationModel(mongoose);
  const messages = createMessageModel(mongoose);
  const transactions = createTransactionModel(mongoose);
  const activity = createActivityMethods(mongoose);
  const owner = new Types.ObjectId();
  const other = new Types.ObjectId();
  const tenantId = 'tenant-a';
  const createdAt = new Date('2026-01-01T12:00:00Z');
  const chat = { createdAt, tenantId, user: owner.toString(), conversationId: 'chat' };
  await Promise.all([
    users.collection.insertMany([
      { _id: owner, tenantId, name: 'Owner', email: 'owner@example.test' },
      { _id: other, tenantId: 'tenant-b', name: 'Other', email: 'other@example.test' },
    ]),
    conversations.collection.insertMany([
      { ...chat, title: 'Retained' },
      { ...chat, conversationId: 'temporary', isTemporary: true },
      { ...chat, conversationId: 'expired', expiredAt: new Date(0) },
      { ...chat, conversationId: 'internal', subagentThread: { parentConversationId: 'chat' } },
      { ...chat, conversationId: 'other-tenant', tenantId: 'tenant-b' },
    ]),
    messages.collection.insertMany([
      { ...chat, messageId: 'prompt', text: 'Question', isCreatedByUser: true },
      {
        ...chat,
        messageId: 'reply',
        content: [
          { type: 'text', text: 'Answer' },
          { type: 'think', think: 'Private' },
        ],
      },
      { ...chat, messageId: 'other-owner', user: other.toString(), text: 'Private' },
      { ...chat, messageId: 'other-tenant', tenantId: 'tenant-b', text: 'Private' },
    ]),
    transactions.collection.insertMany([
      { tenantId, createdAt, model: 'demo', user: owner, tokenType: 'prompt', rawAmount: -12 },
      { tenantId, createdAt, model: 'demo', user: owner, tokenType: 'completion', rawAmount: -8 },
      { tenantId, createdAt, model: 'demo', user: owner, tokenType: 'credits', rawAmount: 100 },
      {
        tenantId: 'tenant-b',
        createdAt,
        model: 'demo',
        user: owner,
        tokenType: 'prompt',
        rawAmount: -100,
      },
    ]),
  ]);

  const [directory, overview, transcript, temporary, outsideTenant] = await Promise.all([
    activity.listActivityUsers(tenantId, 0),
    activity.getActivityOverview(tenantId, owner.toString(), 0),
    activity.listActivityMessages(tenantId, owner.toString(), 'chat', 0),
    activity.listActivityMessages(tenantId, owner.toString(), 'temporary', 0),
    activity.getActivityOverview(tenantId, other.toString(), 0),
  ]);
  expect(directory.items.map(({ id }) => id)).toEqual([owner.toString()]);
  expect(overview?.conversations.items.map(({ id }) => id)).toEqual(['chat']);
  expect(overview?.usage).toEqual({ promptTokens: 12, completionTokens: 8 });
  expect(transcript?.items).toEqual([
    { id: 'prompt', prompt: true, text: 'Question' },
    { id: 'reply', prompt: false, text: 'Answer' },
  ]);
  const dashboard = await activity.getActivityDashboard(tenantId, 0, {
    from: '2026-01-01',
    to: '2026-01-02',
  });
  expect(dashboard).toMatchObject({
    users: 1,
    active: 1,
    conversations: 1,
    tokens: 20,
    items: [{ tokens: 20, conversations: 1, lastActivity: createdAt.toISOString() }],
    models: [{ model: 'demo', tokens: 20 }],
    days: [
      { active: 1, promptTokens: 12, completionTokens: 8 },
      { active: 0, conversations: 0 },
    ],
  });
  expect(temporary).toBeNull();
  expect(outsideTenant).toBeNull();
});
