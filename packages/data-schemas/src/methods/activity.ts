import type {
  ActivityDashboard,
  ActivityDay,
  ActivitySummary,
  ActivityRange,
  ActivityPage,
  ActivityUsage,
  ActivityUser,
  ActivityOverview,
  ActivityMessage,
} from 'librechat-data-provider';
import type { Mongoose } from 'mongoose';
import type { IConversation, IMessage, IUser } from '~/types';
import type { ITransaction } from '~/schema/transaction';

const pageSize = 25;

function page<T, R>(rows: T[], map: (row: T) => R): ActivityPage<R> {
  return { items: rows.slice(0, pageSize).map(map), hasMore: rows.length > pageSize };
}

function partition(tenantId: string | null) {
  return { tenantId: tenantId || { $in: [null, ''] } };
}

function displayText(parts: unknown[], fallback: string): string {
  const text = parts.flatMap((part) => {
    if (!part || typeof part !== 'object' || !('type' in part) || part.type !== 'text') {
      return [];
    }
    return 'text' in part && typeof part.text === 'string' ? [part.text] : [];
  });
  return text.join('\n') || fallback;
}

function retained() {
  return {
    isTemporary: { $ne: true },
    $or: [{ expiredAt: null }, { expiredAt: { $gt: new Date() } }],
  };
}

export interface ActivityMethods {
  getActivityDashboard(
    tenantId: string | null,
    pageIndex: number,
    range: ActivityRange,
  ): Promise<ActivityDashboard>;
  listActivityUsers(
    tenantId: string | null,
    pageIndex: number,
  ): Promise<ActivityPage<ActivityUser>>;
  getActivityOverview(
    tenantId: string | null,
    user: string,
    pageIndex: number,
  ): Promise<ActivityOverview | null>;
  listActivityMessages(
    tenantId: string | null,
    user: string,
    conversationId: string,
    pageIndex: number,
  ): Promise<ActivityPage<ActivityMessage> | null>;
}

export function createActivityMethods(mongoose: Mongoose): ActivityMethods {
  const listActivityUsers = async (tenantId: string | null, pageIndex: number) => {
    const rows = await mongoose
      .model<IUser>('User')
      .find(partition(tenantId), '_id name email')
      .sort({ _id: 1 })
      .skip(pageIndex * pageSize)
      .limit(pageSize + 1)
      .lean();
    return page(rows, (row) => ({
      id: String(row._id),
      name: row.name ?? '',
      email: row.email ?? '',
    }));
  };

  const getActivityOverview = async (tenantId: string | null, user: string, pageIndex: number) => {
    const owner = await mongoose.model<IUser>('User').exists({ _id: user, ...partition(tenantId) });
    if (!owner) {
      return null;
    }

    const [rows, totals] = await Promise.all([
      mongoose
        .model<IConversation>('Conversation')
        .find(
          { user, ...partition(tenantId), ...retained(), subagentThread: null },
          'conversationId title updatedAt',
        )
        .sort({ updatedAt: -1, _id: -1 })
        .skip(pageIndex * pageSize)
        .limit(pageSize + 1)
        .lean(),
      mongoose.model<ITransaction>('Transaction').aggregate<{
        _id: 'prompt' | 'completion';
        total: number;
      }>([{ $match: { user: owner._id, ...partition(tenantId), tokenType: { $in: ['prompt', 'completion'] } } }, { $group: { _id: '$tokenType', total: { $sum: { $abs: { $ifNull: ['$rawAmount', 0] } } } } }]),
    ]);

    const usage: ActivityUsage = {
      promptTokens: totals.find((row) => row._id === 'prompt')?.total ?? 0,
      completionTokens: totals.find((row) => row._id === 'completion')?.total ?? 0,
    };
    return {
      usage,
      conversations: page(rows, (row) => ({
        id: row.conversationId,
        title: row.title ?? '',
        updatedAt: row.updatedAt?.toISOString() ?? '',
      })),
    };
  };

  const listActivityMessages = async (
    tenantId: string | null,
    user: string,
    conversationId: string,
    pageIndex: number,
  ) => {
    const scope = { user, ...partition(tenantId), conversationId, ...retained() };
    const [owner, conversation] = await Promise.all([
      mongoose.model<IUser>('User').exists({ _id: user, ...partition(tenantId) }),
      mongoose.model<IConversation>('Conversation').exists({ ...scope, subagentThread: null }),
    ]);
    if (!owner || !conversation) {
      return null;
    }
    const rows = await mongoose
      .model<IMessage>('Message')
      .find(scope, 'messageId isCreatedByUser text content.type content.text')
      .sort({ createdAt: 1, _id: 1 })
      .skip(pageIndex * pageSize)
      .limit(pageSize + 1)
      .lean();
    return page(rows, (row) => ({
      id: row.messageId,
      prompt: row.isCreatedByUser === true,
      text: displayText(row.content ?? [], row.text ?? ''),
    }));
  };

  const getActivityDashboard: ActivityMethods['getActivityDashboard'] = async (
    tenantId,
    pageIndex,
    range,
  ) => {
    const start = Date.parse(range.from);
    const end = Date.parse(range.to) + 86400000;
    const createdAt = { $gte: new Date(start), $lt: new Date(end) };
    const scope = partition(tenantId);
    const chatModel = mongoose.model<IConversation>('Conversation');
    const transactions = mongoose.model<ITransaction>('Transaction');
    const usage = { ...scope, createdAt, tokenType: { $in: ['prompt', 'completion'] } };
    const amount = { $abs: { $ifNull: ['$rawAmount', 0] } };
    const key = {
      user: { $toString: '$user' },
      date: { $dateToString: { date: '$createdAt', format: '%Y-%m-%d' } },
    };
    type Row = {
      _id: { user: string; date: string };
      last: Date;
      count: number;
      prompt: number;
      completion: number;
    };
    const [directory, users, chats, totals, models] = await Promise.all([
      listActivityUsers(tenantId, pageIndex),
      mongoose.model<IUser>('User').countDocuments(scope),
      chatModel.aggregate<Row>([
        { $match: { ...scope, ...retained(), createdAt, subagentThread: null } },
        {
          $group: {
            _id: key,
            last: { $max: '$createdAt' },
            count: { $sum: 1 },
            prompt: { $sum: 0 },
            completion: { $sum: 0 },
          },
        },
      ]),
      transactions.aggregate<Row>([
        { $match: usage },
        {
          $group: {
            _id: key,
            last: { $max: '$createdAt' },
            count: { $sum: 0 },
            prompt: { $sum: { $cond: [{ $eq: ['$tokenType', 'prompt'] }, amount, 0] } },
            completion: { $sum: { $cond: [{ $eq: ['$tokenType', 'completion'] }, amount, 0] } },
          },
        },
      ]),
      transactions.aggregate<{ model: string; tokens: number }>([
        { $match: usage },
        { $group: { _id: { $ifNull: ['$model', ''] }, tokens: { $sum: amount } } },
        { $sort: { tokens: -1, _id: 1 } },
        { $project: { _id: 0, model: '$_id', tokens: 1 } },
      ]),
    ]);
    const days = new Map<string, ActivityDay & { owners: Set<string> }>();
    for (let time = start; time < end; time += 86400000) {
      const date = new Date(time).toISOString().slice(0, 10);
      days.set(date, {
        date,
        active: 0,
        owners: new Set(),
        conversations: 0,
        promptTokens: 0,
        completionTokens: 0,
      });
    }
    const accounts = new Map<string, ActivitySummary>();
    let conversations = 0;
    let tokens = 0;
    for (const rows of [chats, totals]) {
      for (const row of rows) {
        const { user, date } = row._id;
        const day = days.get(date);
        if (!day || !user) {
          continue;
        }
        day.owners.add(user);
        day.conversations += row.count;
        day.promptTokens += row.prompt;
        day.completionTokens += row.completion;
        conversations += row.count;
        tokens += row.prompt + row.completion;
        const account = accounts.get(user) ?? { conversations: 0, tokens: 0, lastActivity: null };
        account.conversations += row.count;
        account.tokens += row.prompt + row.completion;
        const last = row.last.toISOString();
        if (!account.lastActivity || account.lastActivity < last) {
          account.lastActivity = last;
        }
        accounts.set(user, account);
      }
    }
    return {
      users,
      conversations,
      tokens,
      models,
      active: accounts.size,
      days: Array.from(days.values(), ({ owners, ...day }) => ({ ...day, active: owners.size })),
      hasMore: directory.hasMore,
      items: directory.items.map((user) => ({
        ...user,
        ...(accounts.get(user.id) ?? { conversations: 0, tokens: 0, lastActivity: null }),
      })),
    };
  };

  return { getActivityDashboard, listActivityUsers, getActivityOverview, listActivityMessages };
}
