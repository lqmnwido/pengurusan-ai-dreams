import { Button } from '@librechat/client';
import { useQuery } from '@tanstack/react-query';
import { Navigate, useSearchParams } from 'react-router-dom';
import { dataService, QueryKeys, SystemRoles } from 'librechat-data-provider';
import { ArrowLeft, ChevronLeft, ChevronRight, MessageSquare, Users } from 'lucide-react';
import type { ActivityUsage } from 'librechat-data-provider';
import type { ReactNode } from 'react';
import { useGetStartupConfig } from '~/data-provider';
import { useAuthContext, useLocalize } from '~/hooks';
import i18n from '~/locales/i18n';
import { cn } from '~/utils';

const options = { cacheTime: 0, retry: false, refetchOnWindowFocus: false };

export function readPage(value: string | null) {
  return value && /^\d{1,5}$/.test(value) ? Number(value) : 0;
}

export function Result({
  query,
  children,
}: {
  query: { isLoading: boolean; isError: boolean; refetch: () => unknown };
  children: ReactNode;
}) {
  const localize = useLocalize();
  if (query.isLoading) {
    return (
      <p role="status" className="text-text-secondary px-4 py-6 text-sm">
        {localize('com_activity_loading')}
      </p>
    );
  }
  if (query.isError) {
    return (
      <div role="alert" className="space-y-3 p-4">
        <p>{localize('com_activity_error')}</p>
        <Button variant="outline" onClick={() => void query.refetch()}>
          {localize('com_activity_retry')}
        </Button>
      </div>
    );
  }
  return children;
}

export function Pagination({
  page,
  hasMore,
  label,
  onChange,
}: {
  page: number;
  hasMore?: boolean;
  label: string;
  onChange: (page: number) => void;
}) {
  const localize = useLocalize();
  if (!page && !hasMore) {
    return null;
  }
  return (
    <nav
      aria-label={label}
      className="border-border-light flex items-center justify-between border-t px-3 py-2"
    >
      <Button
        variant="ghost"
        size="sm"
        aria-label={localize('com_activity_previous')}
        disabled={page === 0}
        onClick={() => onChange(page - 1)}
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
      </Button>
      <span className="text-text-secondary text-xs tabular-nums">
        {localize('com_activity_page', { page: page + 1 })}
      </span>
      <Button
        variant="ghost"
        size="sm"
        aria-label={localize('com_activity_next')}
        disabled={!hasMore || page >= 99999}
        onClick={() => onChange(page + 1)}
      >
        <ChevronRight aria-hidden="true" className="size-4" />
      </Button>
    </nav>
  );
}

function TokenUsage({ usage }: { usage: ActivityUsage }) {
  const localize = useLocalize();
  const total = usage.promptTokens + usage.completionTokens;
  const promptShare = total ? usage.promptTokens / total : 0;
  const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });
  const parts = [
    { label: 'com_activity_prompt_tokens', value: usage.promptTokens, color: 'bg-status-info' },
    {
      label: 'com_activity_completion_tokens',
      value: usage.completionTokens,
      color: 'bg-status-success',
    },
  ] as const;
  return (
    <section className="border-border-light bg-surface-primary rounded-2xl border p-5 sm:p-6">
      <h3 className="mb-5 font-semibold">{localize('com_activity_usage')}</h3>
      <div className="grid items-center gap-6 lg:grid-cols-2">
        <div className="flex items-center gap-5">
          <svg
            viewBox="0 0 100 100"
            className="size-24 shrink-0 sm:size-28"
            aria-hidden="true"
            fill="none"
            strokeWidth="11"
          >
            <circle
              cx="50"
              cy="50"
              r="43"
              className={cn('stroke-current', total ? 'text-status-success' : 'text-text-tertiary')}
            />
            {total > 0 && (
              <circle
                cx="50"
                cy="50"
                r="43"
                pathLength="100"
                strokeDasharray={`${promptShare * 100} 100`}
                transform="rotate(-90 50 50)"
                className="text-status-info stroke-current"
              />
            )}
          </svg>
          <dl className="min-w-0">
            <dt className="text-text-secondary text-sm">{localize('com_activity_total_tokens')}</dt>
            <dd className="mt-1 text-3xl font-semibold tracking-tight break-words tabular-nums">
              {total.toLocaleString()}
            </dd>
          </dl>
        </div>
        <dl className="divide-border-light divide-y text-sm">
          {parts.map(({ label, value, color }) => (
            <div key={label} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <dt className="flex items-center gap-2">
                <span className={cn('size-2.5 shrink-0 rounded-full', color)} />
                {localize(label)}
              </dt>
              <dd className="flex items-center gap-3 font-semibold tabular-nums">
                <span>{value.toLocaleString()}</span>
                <span className="bg-surface-secondary text-text-secondary min-w-16 rounded-full px-2 py-1 text-center text-xs font-medium">
                  {total ? percent.format(value / total) : '—'}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

export default function Activity({ embedded = false }: { embedded?: boolean } = {}) {
  const Container = embedded ? 'section' : 'main';
  const Heading = embedded ? 'h2' : 'h1';
  const localize = useLocalize();
  const { user } = useAuthContext();
  const [params, setParams] = useSearchParams();
  const userId = params.get('user') ?? '';
  const conversationId = userId ? (params.get('conversation') ?? '') : '';
  const page = params.get('page');
  const usersPage = readPage(params.get('usersPage') ?? (!userId ? page : null));
  const historyPage = readPage(
    params.get('historyPage') ?? (userId && !conversationId ? page : null),
  );
  const transcriptPage = readPage(params.get('transcriptPage') ?? (conversationId ? page : null));
  const startup = useGetStartupConfig();
  const admin = user?.role === SystemRoles.ADMIN && startup.data?.userActivityEnabled === true;
  const users = useQuery(
    [QueryKeys.adminActivity, user?.id, 'users', usersPage],
    () => dataService.getActivityUsers(usersPage),
    { ...options, enabled: admin },
  );
  const overview = useQuery(
    [QueryKeys.adminActivity, user?.id, 'overview', userId, historyPage],
    () => dataService.getActivityOverview(historyPage, userId),
    { ...options, enabled: admin && !!userId },
  );
  const messages = useQuery(
    [QueryKeys.adminActivity, user?.id, 'messages', userId, conversationId, transcriptPage],
    () => dataService.getActivityMessages(transcriptPage, userId, conversationId),
    { ...options, enabled: admin && !!conversationId },
  );

  if (user?.role === SystemRoles.ADMIN && startup.isLoading) {
    return <p role="status">{localize('com_activity_loading')}</p>;
  }
  if (!admin) {
    return <Navigate to="/c/new" replace />;
  }

  const selection = users.data?.items.find((account) => account.id === userId);
  const history = overview.data?.conversations;
  const selectedChat = history?.items.find((chat) => chat.id === conversationId);
  const usage = overview.data?.usage;
  const update = (changes: Record<string, string | number>) => {
    const next = new URLSearchParams({
      ...(embedded ? { from: params.get('from') ?? '', to: params.get('to') ?? '' } : {}),
      user: userId,
      conversation: conversationId,
      usersPage: String(usersPage),
      historyPage: String(historyPage),
      transcriptPage: String(transcriptPage),
    });
    for (const [key, value] of Object.entries(changes)) {
      next.set(key, String(value));
    }
    for (const [key, value] of [...next]) {
      if (!value || (key.endsWith('Page') && value === '0')) {
        next.delete(key);
      }
    }
    setParams(next);
  };
  const closeTranscript = () => update({ conversation: '', transcriptPage: 0 });
  const openDirectory = () =>
    update({ user: '', conversation: '', historyPage: 0, transcriptPage: 0 });
  const displayName = selection?.name || selection?.email || localize('com_activity_selected_user');

  return (
    <Container className="bg-surface-secondary text-text-primary h-full overflow-auto">
      <div className="mx-auto max-w-screen-2xl px-4 py-5 sm:px-7 sm:py-6">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          {embedded && (
            <Button variant="outline" size="sm" onClick={openDirectory}>
              <ArrowLeft aria-hidden="true" className="me-2 size-4 rtl:rotate-180" />
              {localize('com_ops_back')}
            </Button>
          )}
          <Heading className="text-xl font-semibold tracking-tight sm:text-2xl">
            {localize(embedded ? 'com_ops_history' : 'com_activity_title')}
          </Heading>
        </header>
        <div className="grid items-start gap-5 md:grid-cols-[15rem_minmax(0,1fr)] lg:grid-cols-[19rem_minmax(0,1fr)]">
          <section
            className={cn(
              'border-border-light bg-surface-primary rounded-2xl border',
              userId && 'hidden md:block',
            )}
          >
            <h2 className="border-border-light flex items-center gap-2 border-b px-5 py-4 font-semibold">
              <Users aria-hidden="true" className="size-4" />
              {localize('com_activity_users')}
            </h2>
            <Result query={users}>
              {users.data?.items.length === 0 && (
                <p className="text-text-secondary p-4 text-sm">
                  {localize('com_activity_empty_users')}
                </p>
              )}
              <ul className="space-y-1 p-2 md:max-h-[60vh] md:overflow-y-auto">
                {users.data?.items.map((account) => (
                  <li key={account.id}>
                    <button
                      type="button"
                      aria-current={account.id === userId ? 'true' : undefined}
                      aria-label={
                        account.name && account.email
                          ? `${account.name} (${account.email})`
                          : account.name || account.email || account.id
                      }
                      className="hover:bg-surface-secondary aria-current:bg-surface-tertiary focus-visible:ring-ring-primary flex w-full min-w-0 items-center gap-3 rounded-lg px-2 py-2 text-start focus-visible:ring-2"
                      onClick={() =>
                        update({
                          user: account.id,
                          conversation: '',
                          historyPage: 0,
                          transcriptPage: 0,
                        })
                      }
                    >
                      <span
                        aria-hidden="true"
                        className="bg-surface-tertiary text-text-secondary grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold"
                      >
                        {(account.name || account.email || account.id)
                          .slice(0, 1)
                          .toLocaleUpperCase()}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">
                          {account.name || account.email || account.id}
                        </span>
                        {account.name && (
                          <span className="text-text-secondary block truncate text-xs">
                            {account.email}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </Result>
            <Pagination
              page={usersPage}
              label={localize('com_activity_users')}
              hasMore={users.data?.hasMore}
              onChange={(usersPage) => update({ usersPage })}
            />
          </section>

          {!userId && (
            <div className="border-border-light bg-surface-primary hidden min-h-56 place-content-center justify-items-center gap-3 rounded-2xl border p-6 text-center md:grid">
              <Users aria-hidden="true" className="text-text-secondary size-6" />
              <p className="text-text-secondary text-sm">{localize('com_activity_select_user')}</p>
            </div>
          )}

          {userId && (
            <div className="min-w-0 space-y-5">
              {!embedded && (
                <Button variant="ghost" size="sm" className="md:hidden" onClick={openDirectory}>
                  <ArrowLeft aria-hidden="true" className="me-1 size-4 rtl:rotate-180" />
                  {localize('com_activity_users')}
                </Button>
              )}
              <header className="flex items-center gap-4">
                <span
                  aria-hidden="true"
                  className="bg-surface-primary border-border-light grid size-14 shrink-0 place-items-center rounded-full border text-xl font-semibold"
                >
                  {selection && displayName.slice(0, 1).toLocaleUpperCase()}
                </span>
                <div className="min-w-0">
                  <h2 className="text-2xl font-semibold tracking-tight break-words">
                    {displayName}
                  </h2>
                  {selection?.name && selection.email && (
                    <p className="text-text-secondary mt-1 text-sm break-words">
                      {selection.email}
                    </p>
                  )}
                </div>
              </header>
              <Result query={overview}>{usage && <TokenUsage usage={usage} />}</Result>
              <div
                className={cn(
                  'grid items-start gap-4',
                  conversationId && 'xl:grid-cols-[minmax(12rem,1fr)_minmax(0,2fr)]',
                )}
              >
                <section
                  className={cn(
                    'border-border-light bg-surface-primary min-w-0 rounded-2xl border',
                    conversationId && 'hidden xl:block',
                  )}
                >
                  <h3 className="border-border-light flex items-center gap-2 border-b px-5 py-4 font-semibold">
                    <MessageSquare aria-hidden="true" className="size-4" />
                    {localize('com_activity_history')}
                  </h3>
                  {overview.isSuccess && (
                    <>
                      {history?.items.length === 0 && (
                        <p className="text-text-secondary p-4 text-sm">
                          {localize('com_activity_empty_history')}
                        </p>
                      )}
                      <ul className="divide-border-light divide-y xl:max-h-[55vh] xl:overflow-y-auto">
                        {history?.items.map((chat) => (
                          <li key={chat.id}>
                            <button
                              type="button"
                              aria-current={chat.id === conversationId ? 'true' : undefined}
                              className="hover:bg-surface-secondary aria-current:bg-surface-tertiary focus-visible:ring-ring-primary flex w-full min-w-0 items-center justify-between gap-3 px-5 py-4 text-start focus-visible:ring-2 focus-visible:ring-inset"
                              onClick={() => update({ conversation: chat.id, transcriptPage: 0 })}
                            >
                              <span className="min-w-0">
                                <span className="block text-sm font-medium break-words">
                                  {chat.title || localize('com_activity_untitled')}
                                </span>
                                {chat.updatedAt && (
                                  <time
                                    dateTime={chat.updatedAt}
                                    className="text-text-secondary text-xs"
                                  >
                                    {new Date(chat.updatedAt).toLocaleString(
                                      i18n.language === 'ms' ? 'ms-MY' : undefined,
                                      {
                                        dateStyle: 'medium',
                                        timeStyle: 'short',
                                      },
                                    )}
                                  </time>
                                )}
                              </span>
                              <ChevronRight
                                aria-hidden="true"
                                className="text-text-secondary size-4 shrink-0 rtl:rotate-180"
                              />
                            </button>
                          </li>
                        ))}
                      </ul>
                      <Pagination
                        page={historyPage}
                        label={localize('com_activity_history')}
                        hasMore={history?.hasMore}
                        onChange={(historyPage) =>
                          update({ historyPage, conversation: '', transcriptPage: 0 })
                        }
                      />
                    </>
                  )}
                </section>

                {conversationId && (
                  <section className="border-border-light bg-surface-primary min-w-0 rounded-2xl border">
                    <header className="border-border-light flex items-start gap-2 border-b px-3 py-3">
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={localize('com_activity_back_history')}
                        onClick={closeTranscript}
                      >
                        <ArrowLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
                      </Button>
                      <div className="min-w-0">
                        <h3 className="text-text-secondary text-xs font-medium">
                          {localize('com_activity_transcript')}
                        </h3>
                        {selectedChat && (
                          <p className="text-sm font-semibold break-words">
                            {selectedChat.title || localize('com_activity_untitled')}
                          </p>
                        )}
                      </div>
                    </header>
                    <Result query={messages}>
                      {messages.data?.items.length === 0 && (
                        <p className="text-text-secondary p-4 text-sm">
                          {localize('com_activity_empty')}
                        </p>
                      )}
                      <ol className="space-y-4 p-4 xl:max-h-[55vh] xl:overflow-y-auto">
                        {messages.data?.items.map((message) => (
                          <li
                            key={message.id}
                            className={cn(
                              'rounded-lg px-4 py-3',
                              message.prompt ? 'bg-surface-user-message' : 'bg-surface-secondary',
                            )}
                          >
                            <p className="text-text-secondary mb-1 text-xs font-semibold">
                              {localize(
                                message.prompt ? 'com_activity_prompt' : 'com_activity_response',
                              )}
                            </p>
                            <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">
                              {message.text || localize('com_activity_no_text')}
                            </p>
                          </li>
                        ))}
                      </ol>
                    </Result>
                    <Pagination
                      page={transcriptPage}
                      label={localize('com_activity_transcript')}
                      hasMore={messages.data?.hasMore}
                      onChange={(transcriptPage) => update({ transcriptPage })}
                    />
                  </section>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </Container>
  );
}
