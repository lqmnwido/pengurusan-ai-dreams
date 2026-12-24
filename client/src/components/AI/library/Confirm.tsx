import {
  Button,
  OGDialog,
  OGDialogContent,
  OGDialogHeader,
  OGDialogTitle,
  OGDialogDescription,
} from '@librechat/client';
import { useLocalize } from '~/hooks';

export default function Confirm({
  title,
  description,
  subject,
  pending,
  error,
  close,
  confirm,
}: {
  title: string;
  description: string;
  subject: string;
  pending: boolean;
  error?: string;
  close: () => void;
  confirm: () => void;
}) {
  const localize = useLocalize();
  return (
    <OGDialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) close();
      }}
    >
      <OGDialogContent
        onEscapeKeyDown={(event) => {
          if (pending) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (pending) event.preventDefault();
        }}
      >
        <OGDialogHeader>
          <OGDialogTitle>{title}</OGDialogTitle>
          <OGDialogDescription>{description}</OGDialogDescription>
        </OGDialogHeader>
        <p className="font-medium break-words">{subject}</p>
        <div role="group" aria-label={description} className="space-y-3">
          {error && (
            <p role="alert" className="text-sm">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={pending} onClick={close}>
              {localize('com_ui_cancel')}
            </Button>
            <Button variant="destructive" disabled={pending} onClick={confirm}>
              {localize('com_ui_confirm')}
            </Button>
          </div>
        </div>
      </OGDialogContent>
    </OGDialog>
  );
}
