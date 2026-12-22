export type ActivityPage<T> = { items: T[]; hasMore: boolean };

export type ActivityUser = { id: string; name: string; email: string };
export type ActivityConversation = { id: string; title: string; updatedAt: string };
export type ActivityMessage = { id: string; prompt: boolean; text: string };
export type ActivityUsage = { promptTokens: number; completionTokens: number };

export type ActivityOverview = {
  usage: ActivityUsage;
  conversations: ActivityPage<ActivityConversation>;
};

export type ActivityRange = { from: string; to: string };
export type ActivitySummary = {
  conversations: number;
  tokens: number;
  lastActivity: string | null;
};
export type ActivityDay = ActivityUsage & {
  date: string;
  active: number;
  conversations: number;
};
export type ActivityDashboard = ActivityPage<ActivityUser & ActivitySummary> & {
  users: number;
  active: number;
  conversations: number;
  tokens: number;
  days: ActivityDay[];
  models: { model: string; tokens: number }[];
};
