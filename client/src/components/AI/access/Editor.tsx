import { useId, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { dataService, MutationKeys, QueryKeys } from 'librechat-data-provider';
import {
  Button,
  Input,
  Label,
  OGDialog,
  OGDialogContent,
  OGDialogHeader,
  OGDialogTitle,
  OGDialogDescription,
  OGDialogFooter,
} from '@librechat/client';
import type { AdminAiEntityInput } from 'librechat-data-provider';
import { mutationError } from './common';
import { useLocalize } from '~/hooks';

export type EntityKind = 'role' | 'group';
export type EditableEntity = { key: string; name: string; description?: string };
export function EntityEditor({
  kind,
  current,
  close,
  saved,
}: {
  kind: EntityKind;
  current?: EditableEntity;
  close: () => void;
  saved: () => void;
}) {
  const localize = useLocalize();
  const id = useId();
  const client = useQueryClient();
  const [name, setName] = useState(current?.name ?? '');
  const [description, setDescription] = useState(current?.description ?? '');
  const write = useMutation(
    [MutationKeys.adminAiEntitySave, kind],
    async (input: AdminAiEntityInput) => {
      if (kind === 'role')
        return current
          ? dataService.updateAdminAiRole(current.key, input)
          : dataService.createAdminAiRole(input);
      return current
        ? dataService.updateAdminAiGroup(current.key, input)
        : dataService.createAdminAiGroup(input);
    },
    {
      retry: false,
      onSuccess: async () => {
        await Promise.all(
          [
            QueryKeys.adminAiRoles,
            QueryKeys.adminAiGroups,
            QueryKeys.adminAiUsers,
            QueryKeys.roles,
          ].map((key) => client.invalidateQueries([key])),
        );
        saved();
      },
    },
  );
  const createTitle = kind === 'role' ? 'com_access_add_role' : 'com_access_add_group';
  const editTitle = kind === 'role' ? 'com_access_edit_role' : 'com_access_edit_group';
  return (
    <OGDialog
      open
      onOpenChange={(open) => {
        if (!open && !write.isLoading) close();
      }}
    >
      <OGDialogContent className="max-w-lg">
        <OGDialogHeader>
          <OGDialogTitle>{localize(current ? editTitle : createTitle)}</OGDialogTitle>
          <OGDialogDescription>
            {localize(kind === 'role' ? 'com_access_role_note' : 'com_access_group_note')}
          </OGDialogDescription>
        </OGDialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim() && !write.isLoading)
              write.mutate({ name: name.trim(), description: description.trim() });
          }}
        >
          <div className="space-y-1">
            <Label htmlFor={`${id}-name`}>{localize('com_ui_name')}</Label>
            <Input
              id={`${id}-name`}
              required
              maxLength={500}
              value={name}
              disabled={write.isLoading}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${id}-description`}>{localize('com_ui_description')}</Label>
            <textarea
              id={`${id}-description`}
              maxLength={2000}
              value={description}
              disabled={write.isLoading}
              onChange={(event) => setDescription(event.target.value)}
              className="border-border-light bg-surface-primary w-full rounded-md border p-3 text-sm"
            />
          </div>
          {write.isError && <p role="alert">{localize(mutationError(write.error))}</p>}
          <OGDialogFooter>
            <Button type="button" variant="outline" disabled={write.isLoading} onClick={close}>
              {localize('com_ui_cancel')}
            </Button>
            <Button type="submit" disabled={!name.trim() || write.isLoading}>
              {localize('com_ui_save')}
            </Button>
          </OGDialogFooter>
        </form>
      </OGDialogContent>
    </OGDialog>
  );
}
export function EntityDelete({
  kind,
  current,
  close,
  deleted,
}: {
  kind: EntityKind;
  current: EditableEntity;
  close: () => void;
  deleted: () => void;
}) {
  const localize = useLocalize();
  const client = useQueryClient();
  const remove = useMutation(
    [MutationKeys.adminAiEntityDelete, kind],
    () =>
      kind === 'role'
        ? dataService.deleteAdminAiRole(current.key)
        : dataService.deleteAdminAiGroup(current.key),
    {
      retry: false,
      onSuccess: async () => {
        await Promise.all(
          [
            QueryKeys.adminAiRoles,
            QueryKeys.adminAiGroups,
            QueryKeys.adminAiUsers,
            QueryKeys.roles,
          ].map((key) => client.invalidateQueries([key])),
        );
        deleted();
      },
    },
  );
  return (
    <OGDialog
      open
      onOpenChange={(open) => {
        if (!open && !remove.isLoading) close();
      }}
    >
      <OGDialogContent className="max-w-lg">
        <OGDialogHeader>
          <OGDialogTitle>
            {localize('com_access_delete_title', { name: current.name })}
          </OGDialogTitle>
          <OGDialogDescription>
            {localize(
              kind === 'role' ? 'com_access_delete_role_note' : 'com_access_delete_group_note',
            )}
          </OGDialogDescription>
        </OGDialogHeader>
        {remove.isError && <p role="alert">{localize(mutationError(remove.error))}</p>}
        <OGDialogFooter>
          <Button variant="outline" disabled={remove.isLoading} onClick={close}>
            {localize('com_ui_cancel')}
          </Button>
          <Button variant="destructive" disabled={remove.isLoading} onClick={() => remove.mutate()}>
            {localize('com_ui_delete')}
          </Button>
        </OGDialogFooter>
      </OGDialogContent>
    </OGDialog>
  );
}
