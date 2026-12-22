import { useState } from 'react';
import { Plus, UsersRound } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { dataService, MutationKeys, QueryKeys } from 'librechat-data-provider';
import {
  Button,
  OGDialog,
  OGDialogContent,
  OGDialogHeader,
  OGDialogTitle,
  OGDialogDescription,
} from '@librechat/client';
import type { AdminAiGroup } from 'librechat-data-provider';
import { Failure, Loading, SearchForm, Pages, Person, mutationError } from './common';
import { useAuthContext, useLocalize } from '~/hooks';
import { EntityEditor, EntityDelete } from './Editor';

function Members({ group, close }: { group: AdminAiGroup; close: () => void }) {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const client = useQueryClient();
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState('');
  const [candidateOffset, setCandidateOffset] = useState(0);
  const editable = group.source === 'local';
  const members = useQuery(
    [QueryKeys.adminAiGroupMembers, user?.id, group._id, offset],
    () => dataService.getAdminAiGroupMembers(group._id, offset),
    { retry: false },
  );
  const candidates = useQuery(
    [QueryKeys.adminAiUsers, user?.id, candidateOffset, search],
    () => dataService.getAdminAiUsers(candidateOffset, search),
    { enabled: editable, retry: false },
  );
  const change = useMutation(
    [MutationKeys.adminAiGroupMember, group._id],
    ({ userId, add }: { userId: string; add: boolean }) =>
      add
        ? dataService.addAdminAiGroupMember(group._id, userId)
        : dataService.removeAdminAiGroupMember(group._id, userId),
    {
      retry: false,
      onSuccess: async () => {
        setOffset(0);
        await Promise.all(
          [
            QueryKeys.adminAiGroups,
            QueryKeys.adminAiGroupMembers,
            QueryKeys.adminAiUsers,
            QueryKeys.user,
          ].map((key) => client.invalidateQueries([key])),
        );
      },
    },
  );
  const knownMembers = new Set(members.data?.members.map((member) => member.userId) ?? []);
  return (
    <OGDialog
      open
      onOpenChange={(open) => {
        if (!open && !change.isLoading) close();
      }}
    >
      <OGDialogContent className="max-w-4xl">
        <OGDialogHeader>
          <OGDialogTitle>
            {localize('com_access_group_members_title', { name: group.name })}
          </OGDialogTitle>
          <OGDialogDescription>
            {localize(editable ? 'com_access_members_note' : 'com_access_directory_group')}
          </OGDialogDescription>
        </OGDialogHeader>
        {change.isError && <p role="alert">{localize(mutationError(change.error))}</p>}
        {change.isSuccess && <p role="status">{localize('com_access_members_saved')}</p>}
        <div className="grid min-w-0 gap-6 lg:grid-cols-2">
          <section
            className="min-w-0 space-y-3"
            aria-label={localize('com_access_current_members')}
          >
            <h3 className="font-semibold">{localize('com_access_current_members')}</h3>
            {members.isLoading && <Loading />}
            {members.isError && <Failure retry={() => void members.refetch()} />}
            {!members.isLoading && !members.isError && !members.data?.members.length && (
              <p role="status" className="text-text-secondary text-sm">
                {localize('com_access_members_empty')}
              </p>
            )}
            <ul className="max-h-80 space-y-3 overflow-y-auto">
              {members.data?.members.map((member) => (
                <li
                  key={member.userId}
                  className="border-border-light space-y-2 rounded-lg border p-3"
                >
                  <Person name={member.name} email={member.email} />
                  {editable && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={change.isLoading}
                      aria-label={localize('com_access_remove_member_named', {
                        name: member.name || member.email,
                      })}
                      onClick={() => change.mutate({ userId: member.userId, add: false })}
                    >
                      {localize('com_ui_remove')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            {members.data && (
              <Pages {...members.data} setOffset={setOffset} disabled={change.isLoading} />
            )}
          </section>
          {editable && (
            <section className="min-w-0 space-y-3" aria-label={localize('com_access_add_members')}>
              <h3 className="font-semibold">{localize('com_access_add_members')}</h3>
              <SearchForm
                value={search}
                label={localize('com_access_search_users')}
                submit={(value) => {
                  setSearch(value);
                  setCandidateOffset(0);
                }}
              />
              {candidates.isLoading && <Loading />}
              {candidates.isError && <Failure retry={() => void candidates.refetch()} />}
              {!candidates.isLoading && !candidates.isError && !candidates.data?.users.length && (
                <p role="status" className="text-text-secondary text-sm">
                  {localize('com_access_no_results')}
                </p>
              )}
              <ul className="max-h-64 space-y-3 overflow-y-auto">
                {candidates.data?.users.map((person) => (
                  <li
                    key={person.id}
                    className="border-border-light space-y-2 rounded-lg border p-3"
                  >
                    <Person name={person.name} email={person.email} />
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={change.isLoading || knownMembers.has(person.id)}
                      aria-label={localize('com_access_add_member_named', {
                        name: person.name || person.email,
                      })}
                      onClick={() => change.mutate({ userId: person.id, add: true })}
                    >
                      {localize(
                        knownMembers.has(person.id) ? 'com_access_already_member' : 'com_ui_add',
                      )}
                    </Button>
                  </li>
                ))}
              </ul>
              {candidates.data && (
                <Pages
                  {...candidates.data}
                  offset={candidateOffset}
                  setOffset={setCandidateOffset}
                  disabled={change.isLoading}
                />
              )}
            </section>
          )}
        </div>
      </OGDialogContent>
    </OGDialog>
  );
}

export default function Groups({ notify }: { notify: () => void }) {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState('');
  const [editor, setEditor] = useState<AdminAiGroup | null | undefined>();
  const [deleting, setDeleting] = useState<AdminAiGroup | null>(null);
  const [members, setMembers] = useState<AdminAiGroup | null>(null);
  const groups = useQuery(
    [QueryKeys.adminAiGroups, user?.id, offset, search],
    () => dataService.getAdminAiGroups(offset, search),
    { retry: false },
  );
  return (
    <section className="space-y-4" aria-label={localize('com_access_groups')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">{localize('com_access_groups')}</h3>
          <p className="text-text-secondary text-sm">{localize('com_access_group_note')}</p>
        </div>
        <Button onClick={() => setEditor(null)}>
          <Plus aria-hidden className="size-4" />
          {localize('com_access_add_group')}
        </Button>
      </div>
      <SearchForm
        value={search}
        label={localize('com_access_search_groups')}
        submit={(value) => {
          setSearch(value);
          setOffset(0);
        }}
      />
      {groups.isLoading && <Loading />}
      {groups.isError && <Failure retry={() => void groups.refetch()} />}
      {!groups.isLoading && !groups.isError && !groups.data?.groups.length && (
        <p role="status" className="text-text-secondary p-6 text-center">
          {localize('com_access_groups_empty')}
        </p>
      )}
      <ul className="grid gap-3 lg:grid-cols-2">
        {groups.data?.groups.map((group) => (
          <li key={group._id} className="border-border-light space-y-3 rounded-lg border p-4">
            <div className="flex items-start gap-3">
              <UsersRound aria-hidden className="text-text-secondary mt-1 size-5 shrink-0" />
              <div className="min-w-0 flex-1">
                <h4 className="font-semibold break-words">{group.name}</h4>
                <p className="text-text-secondary text-sm break-words whitespace-pre-wrap">
                  {group.description || localize('com_access_no_description')}
                </p>
              </div>
              <span className="bg-surface-secondary text-text-secondary shrink-0 rounded-md px-2 py-1 text-xs">
                {localize(group.source === 'local' ? 'com_access_local' : 'com_access_directory')}
              </span>
            </div>
            <p className="text-text-secondary text-sm">
              {localize('com_access_member_count', { count: group.memberIds.length })}
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="outline"
                aria-label={localize('com_access_manage_named_group', { name: group.name })}
                onClick={() => setMembers(group)}
              >
                {localize('com_access_manage_members')}
              </Button>
              <Button
                variant="outline"
                disabled={group.source !== 'local'}
                aria-label={localize('com_access_edit_named_group', { name: group.name })}
                onClick={() => setEditor(group)}
              >
                {localize('com_ui_edit')}
              </Button>
              <Button
                variant="outline"
                disabled={group.source !== 'local'}
                aria-label={localize('com_access_delete_named_group', { name: group.name })}
                onClick={() => setDeleting(group)}
              >
                {localize('com_ui_delete')}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {groups.data && <Pages {...groups.data} setOffset={setOffset} />}
      {editor !== undefined && (
        <EntityEditor
          kind="group"
          current={
            editor
              ? { key: editor._id, name: editor.name, description: editor.description }
              : undefined
          }
          close={() => setEditor(undefined)}
          saved={() => {
            setEditor(undefined);
            setOffset(0);
            notify();
          }}
        />
      )}
      {deleting && (
        <EntityDelete
          kind="group"
          current={{ key: deleting._id, name: deleting.name }}
          close={() => setDeleting(null)}
          deleted={() => {
            setDeleting(null);
            setOffset(0);
            notify();
          }}
        />
      )}
      {members && <Members group={members} close={() => setMembers(null)} />}
    </section>
  );
}
