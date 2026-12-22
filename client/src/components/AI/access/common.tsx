import { useId, useState } from 'react';
import { isAxiosError } from 'axios';
import { Search } from 'lucide-react';
import { Button, Input, Label, Spinner } from '@librechat/client';
import { useLocalize } from '~/hooks';

export function Failure({ retry }: { retry?: () => void }) {
  const localize = useLocalize();
  return (
    <div role="alert" className="border-border-light space-y-3 rounded-lg border p-4">
      <p>{localize('com_access_error')}</p>
      {retry && (
        <Button variant="outline" onClick={retry}>
          {localize('com_ui_retry')}
        </Button>
      )}
    </div>
  );
}
export function Loading() {
  const localize = useLocalize();
  return (
    <div role="status" className="flex items-center justify-center gap-2 p-8">
      <Spinner size={20} />
      {localize('com_ui_loading')}
    </div>
  );
}
export function SearchForm({
  value,
  submit,
  label,
}: {
  value: string;
  submit: (value: string) => void;
  label: string;
}) {
  const localize = useLocalize();
  const id = useId();
  const [draft, setDraft] = useState(value);
  const [invalid, setInvalid] = useState(false);
  return (
    <form
      role="search"
      aria-label={label}
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const search = draft.trim();
        setInvalid(search.length === 1);
        if (search.length !== 1) submit(search);
      }}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <Label htmlFor={id}>{label}</Label>
        <Input
          id={id}
          type="search"
          maxLength={200}
          value={draft}
          aria-invalid={invalid}
          onChange={(event) => {
            setDraft(event.target.value);
            setInvalid(false);
            if (!event.target.value) submit('');
          }}
        />
      </div>
      <Button type="submit" variant="outline">
        <Search aria-hidden className="size-4" />
        {localize('com_ui_search')}
      </Button>
      {invalid && (
        <p role="alert" className="w-full text-sm">
          {localize('com_access_search_min')}
        </p>
      )}
    </form>
  );
}
export function Pages({
  offset,
  limit,
  total,
  setOffset,
  disabled = false,
}: {
  offset: number;
  limit: number;
  total: number;
  setOffset: (offset: number) => void;
  disabled?: boolean;
}) {
  const localize = useLocalize();
  return (
    <div className="border-border-light flex flex-wrap items-center justify-between gap-3 border-t pt-4">
      <p className="text-text-secondary text-sm">
        {localize('com_access_page_range', {
          start: total ? offset + 1 : 0,
          end: Math.min(offset + limit, total),
          total,
        })}
      </p>
      <div className="flex gap-2">
        <Button
          variant="outline"
          disabled={!offset || disabled}
          onClick={() => setOffset(Math.max(0, offset - limit))}
        >
          {localize('com_ui_prev')}
        </Button>
        <Button
          variant="outline"
          disabled={offset + limit >= total || disabled}
          onClick={() => setOffset(offset + limit)}
        >
          {localize('com_ui_next')}
        </Button>
      </div>
    </div>
  );
}
export function Person({
  name,
  email,
  own = false,
}: {
  name: string;
  email: string;
  own?: boolean;
}) {
  const localize = useLocalize();
  const initial = (name || email).trim().slice(0, 2).toUpperCase();
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span
        aria-hidden
        className="bg-surface-secondary text-text-secondary flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold"
      >
        {initial}
      </span>
      <div className="min-w-0">
        <p className="font-medium break-words">
          {name || email}
          {own && (
            <span className="text-text-secondary ms-2 text-xs">{localize('com_access_you')}</span>
          )}
        </p>
        <p className="text-text-secondary text-sm break-all">{email}</p>
      </div>
    </div>
  );
}
export function mutationError(error: unknown) {
  if (isAxiosError<{ code?: string }>(error)) {
    if (error.response?.data?.code === 'ADMIN_AI_PROTECTED') return 'com_access_protected' as const;
    if (error.response?.status === 409) return 'com_access_conflict' as const;
    if (error.response?.status === 400) return 'com_access_invalid' as const;
  }
  return 'com_access_save_error' as const;
}
