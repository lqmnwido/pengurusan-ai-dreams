import { Link } from 'react-router-dom';
import { FileText } from 'lucide-react';
import {
  Button,
  OGDialog,
  OGDialogContent,
  OGDialogHeader,
  OGDialogTitle,
  OGDialogDescription,
} from '@librechat/client';
import type { Dataset, TFile } from 'librechat-data-provider';
import { useLocalize } from '~/hooks';

export default function Documents({
  record,
  files,
  close,
  edit,
}: {
  record: Dataset;
  files: TFile[];
  close: () => void;
  edit: () => void;
}) {
  const localize = useLocalize();
  const byId = new Map(files.map((file) => [file.file_id, file]));
  return (
    <OGDialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <OGDialogContent className="max-h-[85dvh] max-w-2xl overflow-y-auto">
        <OGDialogHeader>
          <OGDialogTitle>{record.name}</OGDialogTitle>
          <OGDialogDescription>
            {localize('com_workspace_dataset_documents_help')}
          </OGDialogDescription>
        </OGDialogHeader>
        <ul className="divide-border-light divide-y">
          {record.fileIds.map((id) => {
            const file = byId.get(id);
            return (
              <li key={id} className="flex min-w-0 items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <FileText size={18} aria-hidden="true" className="text-text-secondary shrink-0" />
                  <span className="truncate text-sm">
                    {file?.filename ?? localize('com_workspace_document_unavailable')}
                  </span>
                </div>
                {file && (
                  <Button asChild size="sm" variant="outline">
                    <Link
                      to={`/ai/datasets/documents?${new URLSearchParams({ view: 'files', document: file.filename })}`}
                      onClick={close}
                    >
                      {localize('com_workspace_find_document')}
                    </Link>
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
        {!record.fileIds.length && (
          <p role="status" className="text-text-secondary py-6 text-center text-sm">
            {localize('com_workspace_dataset_no_documents')}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={close}>
            {localize('com_ui_close')}
          </Button>
          <Button onClick={edit}>{localize('com_dataset_edit')}</Button>
        </div>
      </OGDialogContent>
    </OGDialog>
  );
}
