import { useState } from 'react';
import { Button, Input, Label } from '@librechat/client';
import { resolveModelConnection } from 'librechat-data-provider';
import type { ModelProvider } from 'librechat-data-provider';
import { useLocalize } from '~/hooks';

export default function Add({
  providers,
  busy,
  onAdd,
  onConnection,
  onCancel,
}: {
  providers: ModelProvider[];
  busy: boolean;
  onAdd: (provider: ModelProvider, model: string) => void;
  onConnection: () => void;
  onCancel: () => void;
}) {
  const localize = useLocalize();
  const [connection, setConnection] = useState(
    providers.find((provider) => resolveModelConnection(provider) === 'ollama')?.name ??
      providers[0]?.name ??
      '',
  );
  const [id, setId] = useState('');
  const [duplicate, setDuplicate] = useState(false);
  const provider = providers.find((provider) => provider.name === connection);
  const automatic = provider && resolveModelConnection(provider) === 'ollama';
  return (
    <form
      aria-label={localize('com_ai_add_one_model')}
      className="flex min-h-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy || !provider || !id.trim()) return;
        if (
          !provider.models.removed?.includes(id.trim()) &&
          provider.models.default.some(
            (model) => (typeof model === 'string' ? model : model.name) === id.trim(),
          )
        ) {
          setDuplicate(true);
          return;
        }
        onAdd(provider, id.trim());
      }}
    >
      <fieldset disabled={busy} className="space-y-5 overflow-y-auto px-5 py-4">
        <div className="space-y-2">
          <Label htmlFor="add-model-connection">{localize('com_ai_connection')}</Label>
          <select
            id="add-model-connection"
            className="border-border-light bg-surface-primary w-full rounded-md border px-3 py-2 text-sm"
            value={connection}
            onChange={(event) => {
              setConnection(event.target.value);
              setDuplicate(false);
            }}
          >
            {providers.map((provider) => (
              <option key={provider.name} value={provider.name}>
                {provider.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="add-model-id">{localize('com_ai_provider_model_id')}</Label>
          <Input
            id="add-model-id"
            value={id}
            required
            spellCheck={false}
            placeholder={automatic ? 'qwen2.5:3b' : undefined}
            onChange={(event) => {
              setId(event.target.value);
              setDuplicate(false);
            }}
          />
        </div>
        <p className="text-text-secondary text-sm">
          {localize(
            automatic ? 'com_ai_install_auto_description' : 'com_ai_model_add_remote_description',
          )}
        </p>
        {duplicate && (
          <p role="alert" className="text-text-destructive text-sm">
            {localize('com_ai_model_exists')}
          </p>
        )}
        <Button type="button" variant="outline" size="sm" onClick={onConnection}>
          {localize('com_ai_new_connection')}
        </Button>
      </fieldset>
      <div className="border-border-light flex shrink-0 justify-end gap-2 border-t px-5 py-3">
        <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
          {localize('com_ui_cancel')}
        </Button>
        <Button type="submit" disabled={busy || !provider || !id.trim()}>
          {localize(automatic ? 'com_ai_install_and_add' : 'com_ai_add_one_model')}
        </Button>
      </div>
    </form>
  );
}
