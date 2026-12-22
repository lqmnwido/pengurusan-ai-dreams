import { useState } from 'react';
import { ShieldCheck, Plus } from 'lucide-react';
import { Button, Input, Label } from '@librechat/client';
import type { AdminAiRole } from 'librechat-data-provider';
import { EntityEditor, EntityDelete } from './Editor';
import { Failure, Loading } from './common';
import { useLocalize } from '~/hooks';

export default function Roles({
  roles,
  loading,
  error,
  retry,
  notify,
}: {
  roles: AdminAiRole[];
  loading: boolean;
  error: boolean;
  retry: () => void;
  notify: () => void;
}) {
  const localize = useLocalize();
  const [search, setSearch] = useState('');
  const [editor, setEditor] = useState<AdminAiRole | null | undefined>();
  const [deleting, setDeleting] = useState<AdminAiRole | null>(null);
  const visible = roles.filter((role) =>
    `${role.name} ${role.description ?? ''}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <section className="space-y-4" aria-label={localize('com_access_roles')}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold">{localize('com_access_roles')}</h3>
          <p className="text-text-secondary text-sm">{localize('com_access_role_note')}</p>
        </div>
        <Button onClick={() => setEditor(null)}>
          <Plus aria-hidden className="size-4" />
          {localize('com_access_add_role')}
        </Button>
      </div>
      <div className="space-y-1">
        <Label htmlFor="access-role-search">{localize('com_access_search_roles')}</Label>
        <Input
          id="access-role-search"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {loading && <Loading />}
      {error && <Failure retry={retry} />}
      {!loading && !error && !visible.length && (
        <p role="status" className="text-text-secondary p-6 text-center">
          {localize('com_access_no_results')}
        </p>
      )}
      {!error && (
        <ul className="grid gap-3 lg:grid-cols-2">
          {visible.map((role) => {
            const system = ['ADMIN', 'USER'].includes(role.name.toUpperCase());
            return (
              <li key={role.name} className="border-border-light space-y-3 rounded-lg border p-4">
                <div className="flex items-start gap-3">
                  <ShieldCheck aria-hidden className="text-text-secondary mt-1 size-5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <h4 className="font-semibold break-words">{role.name}</h4>
                    <p className="text-text-secondary text-sm break-words whitespace-pre-wrap">
                      {role.description ||
                        localize(system ? 'com_access_system_role' : 'com_access_custom_role')}
                    </p>
                  </div>
                  <span className="bg-surface-secondary text-text-secondary shrink-0 rounded-md px-2 py-1 text-xs">
                    {localize(system ? 'com_access_system' : 'com_access_custom')}
                  </span>
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    variant="outline"
                    disabled={system}
                    aria-label={localize('com_access_edit_named_role', { name: role.name })}
                    onClick={() => setEditor(role)}
                  >
                    {localize('com_ui_edit')}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={system}
                    aria-label={localize('com_access_delete_named_role', { name: role.name })}
                    onClick={() => setDeleting(role)}
                  >
                    {localize('com_ui_delete')}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {editor !== undefined && (
        <EntityEditor
          kind="role"
          current={editor ? { key: editor.name, ...editor } : undefined}
          close={() => setEditor(undefined)}
          saved={() => {
            setEditor(undefined);
            notify();
          }}
        />
      )}
      {deleting && (
        <EntityDelete
          kind="role"
          current={{ key: deleting.name, ...deleting }}
          close={() => setDeleting(null)}
          deleted={() => {
            setDeleting(null);
            notify();
          }}
        />
      )}
    </section>
  );
}
