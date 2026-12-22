import { Button } from '@librechat/client';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { dataService, QueryKeys } from 'librechat-data-provider';
import type { ActivityDashboard, ActivityDay } from 'librechat-data-provider';
import Activity, { Pagination, readPage, Result } from './Activity';
import { useAuthContext, useLocalize } from '~/hooks';

const card = 'bg-surface-primary border-border-light rounded-xl border p-5 min-w-0';
const dayMs = 86400000;
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

function Trend({ days, tokens = false }: { days: ActivityDay[]; tokens?: boolean }) {
  const localize = useLocalize();
  const first = localize(tokens ? 'com_activity_prompt_tokens' : 'com_ops_active');
  const second = localize(tokens ? 'com_activity_completion_tokens' : 'com_ops_chats');
  const points = days.map((day) => ({
    date: day.date,
    a: tokens ? day.promptTokens : day.active,
    b: tokens ? day.completionTokens : day.conversations,
  }));
  const peak = Math.max(1, ...points.map(({ a, b }) => Math.max(a, b)));
  return (
    <section className={card}>
      <h3 className="font-semibold">{localize(tokens ? 'com_activity_usage' : 'com_ops_daily')}</h3>
      <div className="text-text-secondary my-3 flex flex-wrap gap-4 text-xs">
        <span>
          <span className="bg-status-info me-2 inline-block size-2 rounded-full" />
          {first}
        </span>
        <span>
          <span className="bg-status-success me-2 inline-block size-2 rounded-full" />
          {second}
        </span>
      </div>
      <div className="overflow-x-auto">
        <div className="flex gap-2">
          <div className="text-text-secondary flex h-36 flex-col justify-between text-xs tabular-nums">
            <span>{peak.toLocaleString()}</span>
            <span>0</span>
          </div>
          <div className="border-border-light flex h-36 flex-1 items-end justify-around gap-1 border-s border-b">
            {points.map(({ date, a, b }) => {
              const label = `${date} · ${first} ${a.toLocaleString()} · ${second} ${b.toLocaleString()}`;
              return (
                <div
                  key={date}
                  role="img"
                  aria-label={label}
                  title={label}
                  className="flex h-full max-w-12 min-w-2 flex-1 items-end justify-center gap-px"
                >
                  <span
                    className="bg-status-info w-2/5 rounded-t-sm"
                    style={{ height: `${(100 * a) / peak}%` }}
                  />
                  <span
                    className="bg-status-success w-2/5 rounded-t-sm"
                    style={{ height: `${(100 * b) / peak}%` }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="text-text-secondary mt-2 flex justify-between text-xs">
        <span>{days[0]?.date}</span>
        {days.length > 1 && <span>{days.at(-1)?.date}</span>}
      </div>
      <details className="mt-3 text-xs">
        <summary className="cursor-pointer">{localize('com_ops_values')}</summary>
        <table className="mt-2 w-full text-end tabular-nums">
          <thead>
            <tr>
              <th className="text-start">{localize('com_ops_day')}</th>
              <th>{first}</th>
              <th>{second}</th>
            </tr>
          </thead>
          <tbody>
            {points.map(({ date, a, b }) => (
              <tr key={date}>
                <td className="text-start">{date}</td>
                <td>{a.toLocaleString()}</td>
                <td>{b.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}

function Summary({ data }: { data: ActivityDashboard }) {
  const localize = useLocalize();
  const metrics = [
    ['com_activity_users', data.users],
    ['com_ops_active', data.active],
    ['com_ops_chats', data.conversations],
    ['com_activity_total_tokens', data.tokens],
  ] as const;
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {metrics.map(([key, value]) => (
          <div key={key} className={card}>
            <dt className="text-text-secondary text-sm">{localize(key)}</dt>
            <dd className="mt-2 text-2xl font-semibold break-words tabular-nums">
              {value.toLocaleString()}
            </dd>
          </div>
        ))}
      </dl>
      {!data.active && <p role="status">{localize('com_ops_empty')}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Trend days={data.days} />
        <Trend days={data.days} tokens />
      </div>
      <section className={card}>
        <h3 className="mb-3 font-semibold">{localize('com_ops_models')}</h3>
        {!data.tokens && (
          <p className="text-text-secondary text-sm">{localize('com_activity_empty')}</p>
        )}
        <ul className="max-h-56 space-y-3 overflow-auto text-sm">
          {data.models.map(({ model, tokens }) => (
            <li key={model}>
              <div className="flex justify-between gap-4">
                <span className="break-all">{model || localize('com_ops_unknown')}</span>
                <span className="tabular-nums">{tokens.toLocaleString()}</span>
              </div>
              <div className="bg-surface-tertiary mt-1 h-2 rounded-full">
                <div
                  className="bg-status-info h-full rounded-full"
                  style={{ width: `${(100 * tokens) / Math.max(data.tokens, 1)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

export default function Dashboard({ maxDays = 366 }: { maxDays?: number }) {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const [params, setParams] = useSearchParams();
  const today = iso(Date.now());
  const start = (days: number) => iso(Date.parse(today) - (days - 1) * dayMs);
  const from = params.get('from') || start(7);
  const to = params.get('to') || today;
  const page = readPage(params.get('usersPage'));
  const selected = !!params.get('user');
  const valid =
    [from, to].every(
      (date) =>
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        Number.isFinite(Date.parse(date)) &&
        iso(Date.parse(date)) === date,
    ) &&
    from <= to &&
    Date.parse(to) - Date.parse(from) < maxDays * dayMs;
  const query = useQuery(
    [QueryKeys.adminActivity, user?.id, 'dashboard', from, to, page],
    () => dataService.getActivityDashboard(page, { from, to }),
    { enabled: valid && !selected, cacheTime: 0, retry: false, refetchOnWindowFocus: false },
  );
  if (selected) {
    return <Activity embedded />;
  }
  const data = query.data;
  return (
    <section className="bg-surface-secondary text-text-primary h-full overflow-auto">
      <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-semibold tracking-tight">{localize('com_ops_summary')}</h2>
          <div className="flex flex-wrap gap-2">
            {(
              [
                [1, 'com_ops_today'],
                [7, 'com_ops_week'],
                [30, 'com_ops_month'],
              ] as const
            ).map(([days, label]) => {
              const current = from === start(days) && to === today;
              return (
                <Button
                  key={days}
                  size="sm"
                  variant={current ? 'secondary' : 'outline'}
                  aria-pressed={current}
                  onClick={() => setParams({ from: start(days), to: today })}
                >
                  {localize(label)}
                </Button>
              );
            })}
            <Button
              size="sm"
              variant="outline"
              disabled={!valid || query.isFetching}
              onClick={() => void query.refetch()}
            >
              {localize('com_ui_refresh')}
            </Button>
          </div>
        </div>
        <form
          key={from + to}
          className="flex flex-wrap items-end gap-3 text-sm"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            setParams({ from: String(form.get('from')), to: String(form.get('to')) });
          }}
        >
          {(['from', 'to'] as const).map((name) => (
            <label key={name} className="flex flex-col gap-1">
              {localize(name === 'from' ? 'com_ops_from' : 'com_ops_to')}
              <input
                className="bg-surface-primary border-border-light rounded-lg border px-3 py-2"
                type="date"
                name={name}
                required
                defaultValue={name === 'from' ? from : to}
              />
            </label>
          ))}
          <Button type="submit" variant="outline">
            {localize('com_ops_apply')}
          </Button>
        </form>
        <p className="text-text-secondary text-sm">{localize('com_ops_note')}</p>
        {!valid ? (
          <p role="alert">{localize('com_ops_dates', { days: maxDays })}</p>
        ) : (
          <Result query={query}>
            {data && (
              <>
                <Summary data={data} />
                <section className={card}>
                  <h3 className="mb-4 font-semibold">{localize('com_activity_title')}</h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-sm tabular-nums">
                      <thead className="text-text-secondary">
                        <tr>
                          {(
                            [
                              'com_activity_users',
                              'com_auth_email',
                              'com_ops_chats',
                              'com_activity_total_tokens',
                              'com_ops_last',
                            ] as const
                          ).map((key) => (
                            <th className="py-2 pe-4 text-start font-medium" key={key}>
                              {localize(key)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {data.items.map((account) => (
                          <tr key={account.id} className="border-border-light border-t">
                            <td className="py-3 pe-4">
                              <button
                                type="button"
                                className="text-start font-medium underline underline-offset-4"
                                onClick={() =>
                                  setParams({ from, to, usersPage: String(page), user: account.id })
                                }
                              >
                                {account.name || account.email || account.id}
                              </button>
                            </td>
                            <td className="pe-4">{account.email}</td>
                            <td>{account.conversations.toLocaleString()}</td>
                            <td>{account.tokens.toLocaleString()}</td>
                            <td className="whitespace-nowrap">
                              {account.lastActivity?.slice(0, 16).replace('T', ' ') ?? '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!data.items.length && <p>{localize('com_activity_empty_users')}</p>}
                  <Pagination
                    page={page}
                    label={localize('com_activity_users')}
                    hasMore={data.hasMore}
                    onChange={(next) => setParams({ from, to, usersPage: String(next) })}
                  />
                </section>
              </>
            )}
          </Result>
        )}
      </div>
    </section>
  );
}
