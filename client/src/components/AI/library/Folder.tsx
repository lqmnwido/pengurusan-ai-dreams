import { useMemo } from 'react';
import { atom, useAtom } from 'jotai';
import { useMutation } from '@tanstack/react-query';
import { dataService, datasetFolderSchema, MutationKeys } from 'librechat-data-provider';
import {
  Button,
  Input,
  Label,
  OGDialog,
  OGDialogContent,
  OGDialogHeader,
  OGDialogTitle,
  OGDialogDescription,
} from '@librechat/client';
import { useLocalize } from '~/hooks';

export default function Folder({
  parent,
  close,
  saved,
}: {
  parent: string;
  close: () => void;
  saved: (path: string) => void;
}) {
  const localize = useLocalize();
  const state = useMemo(() => atom({ path: parent ? `${parent}/` : '', invalid: false }), [parent]);
  const [form, setForm] = useAtom(state);
  const create = useMutation([MutationKeys.datasetFolderCreate], dataService.createDatasetFolder, {
    onSuccess: ({ path }) => saved(path),
  });
  return (
    <OGDialog
      open
      onOpenChange={(open) => {
        if (!open && !create.isLoading) close();
      }}
    >
      <OGDialogContent>
        <OGDialogHeader>
          <OGDialogTitle>{localize('com_library_new_folder')}</OGDialogTitle>
          <OGDialogDescription>{localize('com_library_folder_hint')}</OGDialogDescription>
        </OGDialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (create.isLoading) return;
            const path = datasetFolderSchema.safeParse(form.path);
            if (!path.success || !path.data) {
              setForm((current) => ({ ...current, invalid: true }));
              return;
            }
            create.mutate(path.data);
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="library-folder-path">{localize('com_library_folder_path')}</Label>
            <Input
              id="library-folder-path"
              required
              maxLength={300}
              value={form.path}
              aria-invalid={form.invalid}
              disabled={create.isLoading}
              onChange={(event) => setForm({ path: event.target.value, invalid: false })}
            />
          </div>
          {form.invalid && <p role="alert">{localize('com_library_folder_invalid')}</p>}
          {create.isError && <p role="alert">{localize('com_library_folder_error')}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={create.isLoading} onClick={close}>
              {localize('com_ui_cancel')}
            </Button>
            <Button type="submit" disabled={create.isLoading || !form.path.trim()}>
              {localize('com_ui_create')}
            </Button>
          </div>
        </form>
      </OGDialogContent>
    </OGDialog>
  );
}
