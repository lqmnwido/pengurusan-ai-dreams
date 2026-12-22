import { useRef, useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Input, Label } from '@librechat/client';
import { QueryKeys, dataService, buildModelUpdateWrite } from 'librechat-data-provider';
import type { ModelProvider, ModelSettingsWrite } from 'librechat-data-provider';
import { useAuthContext, useLocalize } from '~/hooks';
import { categoryLabels } from './categories';

export default function Model({
  provider,
  model,
  revision,
  busy,
  onSave,
  onCancel,
  onConnection,
}: {
  provider: ModelProvider;
  model: string;
  revision: string;
  busy: boolean;
  onSave: (write: ModelSettingsWrite) => void;
  onCancel: () => void;
  onConnection: () => void;
}) {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const [id, setId] = useState(model);
  const [submitting, setSubmitting] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const metadata = useQuery(
    [QueryKeys.modelMetadata, user?.id, provider.name, revision, id.trim()],
    () => dataService.detectModelMetadata({ connection: provider.name, models: [id.trim()] }),
    { enabled: !!user?.id && id === model, retry: false, staleTime: Infinity, cacheTime: 0 },
  );
  const result = metadata.data?.models.find((entry) => entry.id === id.trim());
  const waiting = busy || submitting;
  return (
    <form
      aria-label={localize('com_ai_model_edit')}
      className="flex min-h-0 flex-col"
      onSubmit={async (event) => {
        event.preventDefault();
        if (waiting) return;
        if (
          !id.trim() ||
          provider.models.default.some((entry) => {
            const current = typeof entry === 'string' ? entry : entry.name;
            return current !== model && current === id.trim();
          })
        ) {
          setInvalid(true);
          return;
        }
        setSubmitting(true);
        try {
          const detected = await metadata.refetch();
          const capabilities = detected.data?.models.find(
            (entry) => entry.id === id.trim() && entry.status === 'ready',
          )?.capabilities;
          if (!active.current) return;
          onSave(buildModelUpdateWrite(provider, model, id.trim(), capabilities, revision));
        } finally {
          if (active.current) setSubmitting(false);
        }
      }}
    >
      <div className="space-y-5 overflow-y-auto px-5 py-4">
        <div className="space-y-2">
          <Label htmlFor="selected-model-id">{localize('com_ai_provider_model_id')}</Label>
          <Input
            id="selected-model-id"
            value={id}
            required
            disabled={waiting}
            spellCheck={false}
            onChange={(event) => {
              setId(event.target.value);
              setInvalid(false);
            }}
            onBlur={() => {
              if (id.trim()) void metadata.refetch();
            }}
          />
        </div>
        <div className="space-y-2">
          <span className="text-sm font-medium">{localize('com_ai_model_category')}</span>
          {metadata.isFetching ? (
            <p role="status" className="text-text-secondary text-sm">
              {localize('com_ai_metadata_loading')}
            </p>
          ) : (
            <p className="text-sm">
              {result?.status === 'ready'
                ? result.capabilities.map((value) => localize(categoryLabels[value])).join(', ')
                : localize(
                    result?.status === 'not-installed'
                      ? 'com_ai_model_not_available'
                      : 'com_ai_category_unknown',
                  )}
            </p>
          )}
          <p className="text-text-secondary text-xs">
            {localize(
              result?.status === 'ready' ? 'com_ai_metadata_reported' : 'com_ai_metadata_missing',
            )}
          </p>
        </div>
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-text-secondary">{provider.name}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={waiting}
            onClick={onConnection}
          >
            {localize('com_ai_provider_edit')}
          </Button>
        </div>
        {invalid && (
          <p role="alert" className="text-text-destructive text-sm">
            {localize('com_ai_provider_duplicate')}
          </p>
        )}
      </div>
      <div className="border-border-light flex shrink-0 justify-end gap-2 border-t px-5 py-3">
        <Button type="button" variant="outline" disabled={waiting} onClick={onCancel}>
          {localize('com_ui_cancel')}
        </Button>
        <Button type="submit" disabled={waiting}>
          {localize(waiting ? 'com_ai_provider_saving' : 'com_ui_save')}
        </Button>
      </div>
    </form>
  );
}
