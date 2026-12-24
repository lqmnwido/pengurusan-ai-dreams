import { useMemo } from 'react';
import { atom, useAtom } from 'jotai';
import { useSearchParams } from 'react-router-dom';
import { ShieldCheck, UsersRound, UserRound } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dataService, MutationKeys, QueryKeys, SystemRoles } from 'librechat-data-provider';
import { Button, Dropdown, Tabs, TabsList, TabsTrigger, TabsContent } from '@librechat/client';
import type { AdminAiUser, AdminAiRole } from 'librechat-data-provider';
import { Failure, Loading, SearchForm, Pages, Person, mutationError } from './access/common';
import { useAuthContext, useLocalize } from '~/hooks';
import Heading from './workspace/Heading';
import Groups from './access/Groups';
import Roles from './access/Roles';

function RolePicker({
  person,
  roles,
  own,
}: {
  person: AdminAiUser;
  roles: AdminAiRole[];
  own: boolean;
}) {
  const localize = useLocalize();
  const client = useQueryClient();
  const state = useMemo(() => atom(person.role), [person.role]);
  const [draft, setDraft] = useAtom(state);

  const assign = useMutation(
    [MutationKeys.adminAiRole, person.id],
    () =>
      dataService.assignAdminAiRole({ userId: person.id, role: draft, previousRole: person.role }),
    {
      retry: false,
      onSuccess: () =>
        Promise.all(
          [QueryKeys.adminAiUsers, QueryKeys.roles, QueryKeys.adminAiRoles].map((key) =>
            client.invalidateQueries([key]),
          ),
        ),
      onError: () => {
        void client.invalidateQueries([QueryKeys.adminAiUsers]);
      },
    },
  );
  const options = roles.map((role) => ({ value: role.name, label: role.name }));
  if (!roles.some((role) => role.name === person.role))
    options.unshift({ value: person.role, label: person.role });
  const changed = draft !== person.role;
  return (
    <div className="w-full min-w-0 space-y-2 sm:w-64">
      <Dropdown
        variant="field"
        value={draft}
        options={options}
        searchable
        sameWidth
        ariaLabel={localize('com_ai_admin_assign_role', { 0: person.email })}
        searchPlaceholder={localize('com_access_search_roles')}
        searchEmptyText={localize('com_access_no_results')}
        disabled={own || assign.isLoading}
        className="w-full"
        onChange={(value) => {
          assign.reset();
          setDraft(value);
        }}
      />
      {own && <p className="text-text-secondary text-xs">{localize('com_access_own_role')}</p>}
      {changed && !own && (
        <div className="flex gap-2">
          <Button
            size="sm"
            disabled={assign.isLoading}
            aria-label={localize('com_access_save_role_named', {
              name: person.name || person.email,
            })}
            onClick={() => assign.mutate()}
          >
            {localize('com_ui_save')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={assign.isLoading}
            onClick={() => {
              setDraft(person.role);
              assign.reset();
            }}
          >
            {localize('com_ui_cancel')}
          </Button>
        </div>
      )}
      {assign.isLoading && (
        <p role="status" className="text-text-secondary text-xs">
          {localize('com_access_saving')}
        </p>
      )}
      {assign.isError && (
        <p role="alert" className="text-sm">
          {localize(mutationError(assign.error))}
        </p>
      )}
      {assign.isSuccess && (
        <p role="status" className="text-text-secondary text-xs">
          {localize('com_ai_admin_saved')}
        </p>
      )}
    </div>
  );
}

export default function Users() {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const tab = requested === 'roles' || requested === 'groups' ? requested : 'users';
  const state = useMemo(() => atom({ offset: 0, search: '', notice: false }), []);
  const [{ offset, search, notice }, setState] = useAtom(state);
  const setOffset = (offset: number) => setState((current) => ({ ...current, offset }));
  const setSearch = (search: string) => setState((current) => ({ ...current, search }));
  const setNotice = (notice: boolean) => setState((current) => ({ ...current, notice }));
  const enabled = user?.role === SystemRoles.ADMIN && user.isSuperAdmin === true;
  const users = useQuery(
    [QueryKeys.adminAiUsers, user?.id, offset, search],
    () => dataService.getAdminAiUsers(offset, search),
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
  const groups = useQuery(
    [QueryKeys.adminAiGroups, user?.id, 0, ''],
    () => dataService.getAdminAiGroups(0, ''),
    { enabled, retry: false },
  );
  if (!enabled) return <p role="status">{localize('com_ai_permission_required')}</p>;
  const stats = [
    { title: 'com_access_users' as const, icon: UserRound, total: users.data?.total },
    { title: 'com_access_roles' as const, icon: ShieldCheck, total: roles.data?.length },
    { title: 'com_access_groups' as const, icon: UsersRound, total: groups.data?.total },
  ];
  return (
    <section
      aria-label={localize('com_ai_admin_title')}
      className="mx-auto w-full max-w-7xl space-y-6"
    >
      <Heading
        title={localize('com_access_title')}
        description={localize('com_access_description')}
      />
      <dl className="border-border-light flex flex-wrap items-center gap-x-6 gap-y-3 border-b pb-4">
        {stats.map(({ title, icon: Icon, total }) => (
          <div key={title} className="flex items-center gap-2">
            <Icon aria-hidden className="text-text-secondary size-5" />
            <div>
              <dt className="text-text-secondary text-sm">{localize(title)}</dt>
              <dd className="text-lg font-semibold tabular-nums">{total ?? '—'}</dd>
            </div>
          </div>
        ))}
      </dl>
      {notice && (
        <p role="status" className="border-border-light rounded-lg border p-3 text-sm">
          {localize('com_access_saved')}
        </p>
      )}
      <Tabs
        value={tab}
        onValueChange={(value) => {
          setNotice(false);
          const next = new URLSearchParams(params);
          if (value === 'users') next.delete('tab');
          else next.set('tab', value);
          setParams(next);
        }}
      >
        <TabsList aria-label={localize('com_access_title')}>
          <TabsTrigger value="users">{localize('com_access_users')}</TabsTrigger>
          <TabsTrigger value="roles">{localize('com_access_roles')}</TabsTrigger>
          <TabsTrigger value="groups">{localize('com_access_groups')}</TabsTrigger>
        </TabsList>
        <TabsContent value="users">
          <div className="space-y-4">
            <SearchForm
              value={search}
              label={localize('com_access_search_users')}
              submit={(value) => {
                setSearch(value);
                setOffset(0);
              }}
            />
            {(users.isLoading || roles.isLoading) && <Loading />}
            {(users.isError || roles.isError) && (
              <Failure
                retry={() => {
                  if (users.isError) void users.refetch();
                  if (roles.isError) void roles.refetch();
                }}
              />
            )}
            {!users.isLoading && !roles.isLoading && !users.isError && !roles.isError && (
              <>
                <div className="border-border-light overflow-x-auto rounded-lg border">
                  <table className="w-full border-collapse text-start text-sm">
                    <thead className="bg-surface-secondary text-text-secondary">
                      <tr>
                        <th scope="col" className="px-4 py-3 text-start font-medium">
                          {localize('com_access_person')}
                        </th>
                        <th scope="col" className="px-4 py-3 text-start font-medium">
                          {localize('com_access_sign_in')}
                        </th>
                        <th scope="col" className="px-4 py-3 text-start font-medium">
                          {localize('com_ai_admin_role')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-border-light divide-y">
                      {users.data?.users.map((person) => (
                        <tr key={person.id} className="align-top">
                          <td className="min-w-48 px-4 py-4">
                            <Person
                              name={person.name}
                              email={person.email}
                              own={person.id === user?.id}
                            />
                          </td>
                          <td className="px-4 py-4">
                            <span className="bg-surface-secondary text-text-secondary inline-flex rounded-md px-2 py-1 text-xs">
                              {localize(
                                !person.provider || person.provider === 'local'
                                  ? 'com_access_local'
                                  : 'com_access_sso',
                              )}
                            </span>
                          </td>
                          <td className="px-4 py-4">
                            <RolePicker
                              person={person}
                              roles={roles.data ?? []}
                              own={person.id === user?.id}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!users.data?.users.length && (
                    <p role="status" className="text-text-secondary p-8 text-center">
                      {localize('com_access_no_results')}
                    </p>
                  )}
                </div>
                {users.data && <Pages {...users.data} setOffset={setOffset} />}
              </>
            )}
          </div>
        </TabsContent>
        <TabsContent value="roles">
          <Roles
            roles={roles.data ?? []}
            loading={roles.isLoading}
            error={roles.isError}
            retry={() => void roles.refetch()}
            notify={() => setNotice(true)}
          />
        </TabsContent>
        <TabsContent value="groups">
          <Groups notify={() => setNotice(true)} />
        </TabsContent>
      </Tabs>
    </section>
  );
}
