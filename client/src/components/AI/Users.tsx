import { useState } from 'react';
import { Button, Spinner } from '@librechat/client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dataService, MutationKeys, QueryKeys, SystemRoles } from 'librechat-data-provider';
import { useAuthContext, useLocalize } from '~/hooks';

export default function Users() {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const client = useQueryClient();
  const [offset, setOffset] = useState(0);
  const enabled = user?.role === SystemRoles.ADMIN;
  const users = useQuery(
    [QueryKeys.adminAiUsers, user?.id, offset],
    () => dataService.getAdminAiUsers(offset),
    { enabled, retry: false },
  );
  const roles = useQuery(
    [QueryKeys.adminAiRoles, user?.id],
    async () => {
      const first = await dataService.getAdminAiRoles(0);
      const remaining = await Promise.all(
        Array.from({ length: Math.max(0, Math.ceil(first.total / first.limit) - 1) }, (_, index) =>
          dataService.getAdminAiRoles((index + 1) * first.limit),
        ),
      );
      return [first, ...remaining].flatMap((page) => page.roles);
    },
    { enabled, retry: false },
  );
  const assign = useMutation([MutationKeys.adminAiRole], dataService.assignAdminAiRole, {
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries([QueryKeys.adminAiUsers]),
        client.invalidateQueries([QueryKeys.roles]),
      ]);
    },
  });
  if (!enabled) return <p role="status">{localize('com_ai_permission_required')}</p>;
  if (users.isLoading || roles.isLoading)
    return (
      <div role="status" className="flex items-center gap-2">
        <Spinner size={20} />
        {localize('com_ui_loading')}
      </div>
    );
  if (users.isError || roles.isError)
    return (
      <div role="alert" className="space-y-3">
        <p>{localize('com_ai_admin_error')}</p>
        <Button
          variant="outline"
          onClick={() => {
            if (users.isError) void users.refetch();
            if (roles.isError) void roles.refetch();
          }}
        >
          {localize('com_ui_retry')}
        </Button>
      </div>
    );
  return (
    <section
      aria-label={localize('com_ai_admin_title')}
      className="mx-auto w-full max-w-5xl space-y-4"
    >
      <p className="text-text-secondary text-sm">{localize('com_ai_admin_description')}</p>
      {assign.isError && (
        <p role="alert" className="text-text-destructive">
          {localize('com_ai_admin_assign_error')}
        </p>
      )}
      {assign.isSuccess && <p role="status">{localize('com_ai_admin_saved')}</p>}
      {!users.data?.users.length && <p role="status">{localize('com_ai_admin_empty')}</p>}
      <ul className="space-y-3">
        {users.data?.users.map((person) => (
          <li
            key={person.id}
            className="border-border-light flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"
          >
            <div>
              <h2 className="font-medium">{person.name || person.email}</h2>
              <p className="text-text-secondary text-sm">{person.email}</p>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <span>{localize('com_ai_admin_role')}</span>
              <select
                aria-label={localize('com_ai_admin_assign_role', { 0: person.email })}
                value={person.role}
                className="border-border-light bg-surface-primary text-text-primary rounded-md border px-3 py-2"
                disabled={assign.isLoading || person.id === user?.id}
                onChange={(event) =>
                  assign.mutate({
                    userId: person.id,
                    role: event.target.value,
                    previousRole: person.role,
                  })
                }
              >
                {!roles.data?.some((role) => role.name === person.role) && (
                  <option value={person.role}>{person.role}</option>
                )}
                {roles.data?.map((role) => (
                  <option key={role.name} value={role.name}>
                    {role.name}
                  </option>
                ))}
              </select>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex justify-end gap-2">
        <Button
          variant="outline"
          disabled={offset === 0 || assign.isLoading}
          onClick={() => setOffset(Math.max(0, offset - (users.data?.limit ?? 20)))}
        >
          {localize('com_ui_prev')}
        </Button>
        <Button
          variant="outline"
          disabled={
            !users.data || offset + users.data.limit >= users.data.total || assign.isLoading
          }
          onClick={() => setOffset(offset + (users.data?.limit ?? 20))}
        >
          {localize('com_ui_next')}
        </Button>
      </div>
    </section>
  );
}
