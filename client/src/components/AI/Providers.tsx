import { useRef, useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  Dropdown,
  Input,
  Label,
  OGDialog,
  OGDialogContent,
  OGDialogHeader,
  OGDialogTitle,
  OGDialogDescription,
} from '@librechat/client';
import {
  QueryKeys,
  MutationKeys,
  dataService,
  modelConnectionSchema,
  buildModelProviderWrite,
  getModelSettingsError,
  resolveModelConnection,
  buildModelUpdateWrite,
  buildModelDisableWrite,
  buildModelRemoveWrite,
  installModel,
  ModelInstallError,
} from 'librechat-data-provider';
import type { ModelProvider, ModelProviderDraft, ModelConnection } from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks';
import type { Installation } from './Install';
import { useAuthContext, useLocalize } from '~/hooks';
import Catalog from './Catalog';
import Install from './Install';
import Model from './Model';
import Add from './Add';

const runtimeURLs: Record<ModelConnection, string> = {
  ollama: 'http://127.0.0.1:11434/v1',
  vllm: 'http://127.0.0.1:8000/v1',
  huggingface: '',
  custom: '',
};

const errorLabels: Record<ReturnType<typeof getModelSettingsError>, TranslationKeys> = {
  forbidden: 'com_ai_provider_forbidden',
  conflict: 'com_ai_provider_conflict',
  invalid: 'com_ai_provider_invalid',
  partial: 'com_ai_provider_partial',
  unavailable: 'com_ai_provider_error',
};

function newDraft(): ModelProviderDraft {
  return {
    name: '',
    baseURL: 'http://127.0.0.1:11434/v1',
    apiKey: '',
    modelConnection: 'ollama',
    fetchModels: true,
    models: [{ id: '', capabilities: [] }],
  };
}

export function providerToDraft(provider: ModelProvider): ModelProviderDraft {
  return {
    name: provider.name,
    baseURL: provider.baseURL,
    apiKey: '',
    modelConnection: resolveModelConnection(provider),
    fetchModels: provider.models.fetch === true,
    models: provider.models.default.map((entry) => {
      const id = typeof entry === 'string' ? entry : entry.name;
      return {
        id,
        capabilities: provider.modelCapabilities?.[id] ?? [],
      };
    }),
  };
}

function ProviderForm({
  original,
  revision,
  busy,
  onSave,
  onCancel,
}: {
  original?: ModelProvider;
  revision: string;
  busy: boolean;
  onSave: (draft: ModelProviderDraft, revision: string) => void;
  onCancel: () => void;
}) {
  const localize = useLocalize();
  const [draft, setDraft] = useState(() => (original ? providerToDraft(original) : newDraft()));
  const [noAuth, setNoAuth] = useState(false);
  const [validation, setValidation] = useState<TranslationKeys | null>(null);
  const change = (patch: Partial<ModelProviderDraft>) => {
    setValidation(null);
    setDraft((value) => ({ ...value, ...patch }));
  };

  return (
    <form
      className="flex min-h-0 flex-col"
      aria-label={localize(original ? 'com_ai_provider_edit' : 'com_ai_provider_add')}
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        let address: URL;
        try {
          address = new URL(draft.baseURL);
        } catch {
          setValidation('com_ai_provider_url_invalid');
          return;
        }
        if (
          !['http:', 'https:'].includes(address.protocol) ||
          address.username ||
          address.password
        ) {
          setValidation('com_ai_provider_url_invalid');
          return;
        }
        if (
          !draft.name.trim() ||
          !draft.models.length ||
          draft.models.some((model) => !model.id.trim())
        ) {
          setValidation('com_ai_provider_required');
          return;
        }
        if (new Set(draft.models.map((model) => model.id.trim())).size !== draft.models.length) {
          setValidation('com_ai_provider_duplicate');
          return;
        }
        if (
          !noAuth &&
          !draft.apiKey.trim() &&
          (!original || draft.baseURL.trim() !== original.baseURL)
        ) {
          setValidation('com_ai_provider_key_required');
          return;
        }
        onSave({ ...draft, apiKey: noAuth ? 'local-runtime' : draft.apiKey }, revision);
      }}
    >
      <div className="min-h-0 overflow-y-auto px-5 py-4">
        <fieldset disabled={busy} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="provider-name">{localize('com_ai_provider_name')}</Label>
              <Input
                id="provider-name"
                value={draft.name}
                disabled={!!original}
                required
                maxLength={100}
                onChange={(event) => change({ name: event.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label id="provider-runtime-label">{localize('com_ai_provider_connection')}</Label>
              <Dropdown
                variant="field"
                aria-labelledby="provider-runtime-label"
                ariaLabel={localize('com_ai_provider_connection')}
                value={draft.modelConnection}
                options={[
                  { value: 'ollama', label: 'Ollama' },
                  { value: 'vllm', label: 'vLLM' },
                  { value: 'huggingface', label: 'Hugging Face' },
                  { value: 'custom', label: localize('com_ai_provider_custom') },
                ]}
                onChange={(value) => {
                  const connection = modelConnectionSchema.safeParse(value);
                  if (!connection.success) return;
                  change({
                    modelConnection: connection.data,
                    ...(!original &&
                    ['http://127.0.0.1:11434/v1', 'http://127.0.0.1:8000/v1'].includes(
                      draft.baseURL,
                    )
                      ? { baseURL: runtimeURLs[connection.data] }
                      : {}),
                  });
                }}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="provider-address">{localize('com_ai_provider_address')}</Label>
            <Input
              id="provider-address"
              type="url"
              required
              value={draft.baseURL}
              onChange={(event) => change({ baseURL: event.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="provider-key">{localize('com_ai_provider_key')}</Label>
            <Input
              id="provider-key"
              type="password"
              autoComplete="new-password"
              value={draft.apiKey}
              disabled={noAuth}
              onChange={(event) => change({ apiKey: event.target.value })}
            />
            <p className="text-text-secondary text-xs">
              {localize(
                original ? 'com_ai_provider_key_preserved' : 'com_ai_provider_key_description',
              )}
            </p>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={noAuth}
                onChange={(event) => {
                  setNoAuth(event.target.checked);
                  change({ apiKey: '' });
                }}
              />
              {localize('com_ai_provider_no_auth')}
            </label>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.fetchModels}
              onChange={(event) => change({ fetchModels: event.target.checked })}
            />
            {localize('com_ai_provider_fetch')}
          </label>
          {!original && (
            <div className="border-border-light space-y-3 border-t pt-4">
              <h3 className="text-sm font-medium">{localize('com_ai_provider_model_ids')}</h3>
              {draft.models.map((model, index) => (
                <fieldset key={index} className="space-y-2">
                  <legend className="sr-only">
                    {localize('com_ai_provider_model_number', { number: index + 1 })}
                  </legend>
                  <Label className="sr-only" htmlFor={`provider-model-${index}`}>
                    {localize('com_ai_provider_model_id')}
                  </Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id={`provider-model-${index}`}
                      value={model.id}
                      placeholder={localize('com_ai_provider_model_placeholder')}
                      spellCheck={false}
                      autoCapitalize="none"
                      required
                      onChange={(event) =>
                        change({
                          models: draft.models.map((entry, position) =>
                            position === index
                              ? {
                                  ...entry,
                                  id: event.target.value,
                                  capabilities: [],
                                }
                              : entry,
                          ),
                        })
                      }
                    />
                    {draft.models.length > 1 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        aria-label={localize('com_ai_provider_remove_model')}
                        onClick={() =>
                          change({
                            models: draft.models.filter((_, position) => position !== index),
                          })
                        }
                      >
                        <X className="size-4" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </fieldset>
              ))}
              <Button
                variant="outline"
                type="button"
                onClick={() => change({ models: [...draft.models, { id: '', capabilities: [] }] })}
              >
                {localize('com_ai_provider_add_model')}
              </Button>
            </div>
          )}
        </fieldset>
        {validation && (
          <p role="alert" className="text-text-destructive px-5 py-2 text-sm">
            {localize(validation)}
          </p>
        )}
      </div>
      <div className="border-border-light flex shrink-0 justify-end gap-2 border-t px-5 py-3">
        <Button variant="outline" type="button" disabled={busy} onClick={onCancel}>
          {localize('com_ui_cancel')}
        </Button>
        <Button type="submit" disabled={busy}>
          {localize(busy ? 'com_ai_provider_saving' : 'com_ui_save')}
        </Button>
      </div>
    </form>
  );
}

export default function Providers() {
  const localize = useLocalize();
  const { user } = useAuthContext();
  const client = useQueryClient();
  const trigger = useRef<HTMLButtonElement | null>(null);
  const add = useRef<HTMLButtonElement | null>(null);
  const live = useRef(true);
  const transfer = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const [adding, setAdding] = useState(false);
  const [installation, setInstallation] = useState<Installation | null>(null);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      transfer.current?.abort();
    };
  }, []);
  const [restoreFocus, setRestoreFocus] = useState(false);
  const [editor, setEditor] = useState<{
    original?: ModelProvider;
    revision: string;
    model?: string;
  } | null>(null);
  const [removing, setRemoving] = useState<{
    provider: ModelProvider;
    model: string;
    disabled: boolean;
    remove?: boolean;
    revision: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<TranslationKeys | null>(null);
  const capabilities = useQuery(
    [QueryKeys.modelSettingsCapabilities, user?.id],
    dataService.getModelSettingsCapabilities,
    { enabled: !!user?.id, retry: false, cacheTime: 0 },
  );
  const canManage = capabilities.data?.includes('manage:configs') === true;
  const settings = useQuery([QueryKeys.modelSettings, user?.id], dataService.getModelSettings, {
    enabled: canManage,
    retry: false,
    cacheTime: 0,
  });
  const base = settings.data?.layers.find(
    (layer) => layer.principalType === 'role' && layer.principalId === '__base__',
  );
  const revision = base?.revision ?? 'absent';
  const providers = settings.data?.resolved.endpoints?.custom ?? [];
  const write = useMutation([MutationKeys.modelSettings], dataService.updateModelSettings, {
    cacheTime: 0,
    onSuccess: async () => {
      if (removing) trigger.current = add.current;
      setEditor(null);
      setAdding(false);
      setRemoving(null);
      setFeedback('com_ai_provider_saved');
      await Promise.all(
        [
          QueryKeys.modelMetadata,
          QueryKeys.modelSettings,
          QueryKeys.endpoints,
          QueryKeys.models,
          QueryKeys.startupConfig,
          QueryKeys.tokenConfig,
        ].map((key) => client.invalidateQueries([key])),
      );
    },
    onError: (error) => {
      setFeedback(errorLabels[getModelSettingsError(error)]);
      void client.invalidateQueries([QueryKeys.modelSettings]);
    },
    onSettled: () => write.reset(),
  });

  const pull = useMutation(
    [MutationKeys.modelInstall],
    async (input: { connection: string; models: string[]; signal: AbortSignal; run: number }) => {
      for (let index = 0; index < input.models.length; index++) {
        if (input.signal.aborted) throw new ModelInstallError('MODEL_INSTALL_CANCELLED');
        const model = input.models[index];
        if (live.current && input.run === sequence.current)
          setInstallation((state) =>
            state
              ? {
                  ...state,
                  index,
                  progress: { type: 'progress', stage: 'checking', completed: 0, total: 0 },
                }
              : null,
          );
        await installModel({ connection: input.connection, model }, input.signal, (progress) => {
          if (live.current && input.run === sequence.current)
            setInstallation((state) => (state ? { ...state, index, progress } : null));
        });
      }
    },
    {
      cacheTime: 0,
      retry: false,
      onSuccess: (_result, input) => {
        if (live.current && input.run === sequence.current)
          setInstallation((state) => (state ? { ...state, done: true } : null));
      },
      onSettled: async () => {
        await Promise.all(
          [QueryKeys.modelMetadata, QueryKeys.models, QueryKeys.endpoints].map((key) =>
            client.invalidateQueries([key]),
          ),
        );
      },
    },
  );
  const beginInstall = (connection: string, models: string[]) => {
    if (!live.current) return;
    transfer.current?.abort();
    const controller = new AbortController();
    transfer.current = controller;
    const run = ++sequence.current;
    setAdding(false);
    setEditor(null);
    setRemoving(null);
    setFeedback(null);
    setInstallation({
      connection,
      models,
      index: 0,
      done: false,
      progress: { type: 'progress', stage: 'checking', completed: 0, total: 0 },
    });
    pull.mutate({ connection, models, signal: controller.signal, run });
  };

  useEffect(() => {
    if (!restoreFocus || write.isLoading) return;
    (trigger.current?.isConnected ? trigger.current : add.current)?.focus();
    setRestoreFocus(false);
  }, [restoreFocus, write.isLoading]);

  const close = () => {
    if (write.isLoading) return;
    transfer.current?.abort();
    sequence.current++;
    setInstallation(null);
    setAdding(false);
    pull.reset();
    setEditor(null);
    setRemoving(null);
    setFeedback(null);
  };

  let settingsError: TranslationKeys | null = null;
  if (capabilities.isError && getModelSettingsError(capabilities.error) !== 'forbidden')
    settingsError = 'com_ai_provider_access_error';
  if (settings.isError) settingsError = errorLabels[getModelSettingsError(settings.error)];
  if (base?.isActive === false) settingsError = 'com_ai_provider_inactive';
  let dialogTitle: TranslationKeys = 'com_ai_provider_add';
  if (editor?.original) dialogTitle = 'com_ai_provider_edit';
  if (editor?.model) dialogTitle = 'com_ai_model_edit';
  if (removing) dialogTitle = removing.disabled ? 'com_ai_model_disable' : 'com_ai_model_enable';
  if (removing?.remove) dialogTitle = 'com_ai_model_remove';
  if (adding) dialogTitle = 'com_ai_add_one_model';
  if (installation) dialogTitle = 'com_ai_install_title';
  let dialogDescription: TranslationKeys = 'com_ai_provider_form_description';
  if (editor?.model) dialogDescription = 'com_ai_model_edit_description';
  if (removing)
    dialogDescription = removing.disabled
      ? 'com_ai_model_disable_confirm'
      : 'com_ai_model_enable_confirm';
  if (removing?.remove) dialogDescription = 'com_ai_model_remove_confirm';
  if (adding || installation) dialogDescription = 'com_ai_install_auto_description';

  return (
    <section className="space-y-5" aria-label={localize('com_ai_models')}>
      {feedback && !editor && !removing && !adding && !installation && (
        <p role={feedback === 'com_ai_provider_saved' ? 'status' : 'alert'} className="text-sm">
          {localize(feedback)}
        </p>
      )}
      <Catalog
        controls={{
          providers,
          canManage,
          userId: user?.id,
          revision,
          busy: write.isLoading || pull.isLoading || base?.isActive === false,
          loading: capabilities.isLoading || (canManage && settings.isLoading),
          error: settingsError,
          refreshing: settings.isFetching,
          addRef: add,
          onAdd: (button) => {
            trigger.current = button;
            setFeedback(null);
            setRemoving(null);
            if (providers.length) setAdding(true);
            else setEditor({ revision });
          },
          onInstall: (provider, model, button) => {
            trigger.current = button;
            beginInstall(provider.name, [model]);
          },
          onEdit: (original, model, button) => {
            trigger.current = button;
            setFeedback(null);
            setRemoving(null);
            setEditor({ original, revision, model });
          },
          onDisable: (provider, model, button) => {
            trigger.current = button;
            setFeedback(null);
            setEditor(null);
            setRemoving({
              provider,
              model,
              disabled: !provider.models.disabled?.includes(model),
              revision,
            });
          },
          onRemove: (provider, model, button) => {
            trigger.current = button;
            setFeedback(null);
            setEditor(null);
            setRemoving({ provider, model, disabled: false, remove: true, revision });
          },
          onRefresh: () => {
            void capabilities.refetch();
            if (canManage) void settings.refetch();
          },
        }}
      />
      <OGDialog
        open={!!editor || !!removing || adding || !!installation}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <OGDialogContent
          showCloseButton={false}
          className="flex max-h-[90dvh] w-11/12 max-w-2xl flex-col gap-0 overflow-hidden p-0"
          onInteractOutside={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            setRestoreFocus(true);
          }}
        >
          <OGDialogHeader className="shrink-0 px-5 py-4 text-start">
            <div className="flex items-center justify-between gap-3">
              <OGDialogTitle>{localize(dialogTitle)}</OGDialogTitle>
              <Button
                variant="ghost"
                size="sm"
                aria-label={localize('com_ui_close')}
                disabled={write.isLoading}
                onClick={close}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>
            <OGDialogDescription>
              {localize(dialogDescription, { name: removing?.model ?? '' })}
            </OGDialogDescription>
          </OGDialogHeader>
          {feedback && feedback !== 'com_ai_provider_saved' && (
            <p role="alert" className="text-text-destructive px-5 pt-3 text-sm">
              {localize(feedback)}
            </p>
          )}
          {installation && (
            <Install
              state={installation}
              error={pull.error}
              busy={pull.isLoading}
              onClose={close}
              onRetry={() =>
                beginInstall(installation.connection, installation.models.slice(installation.index))
              }
            />
          )}
          {adding && (
            <Add
              providers={providers}
              busy={write.isLoading}
              onCancel={close}
              onConnection={() => {
                setAdding(false);
                setEditor({ revision });
              }}
              onAdd={async (provider, model) => {
                try {
                  await write.mutateAsync(
                    buildModelUpdateWrite(provider, model, model, undefined, revision),
                  );
                  if (resolveModelConnection(provider) === 'ollama')
                    beginInstall(provider.name, [model]);
                } catch {
                  /* The mutation displays the safe configuration error. */
                }
              }}
            />
          )}
          {editor?.original && editor.model && (
            <Model
              key={editor.model}
              provider={editor.original}
              model={editor.model}
              revision={editor.revision}
              busy={write.isLoading}
              onSave={(change) => write.mutate(change)}
              onCancel={close}
              onConnection={() =>
                setEditor({ original: editor.original, revision: editor.revision })
              }
            />
          )}
          {editor && !editor.model && (
            <ProviderForm
              key={editor.original?.name ?? 'new'}
              original={editor.original}
              revision={editor.revision}
              busy={write.isLoading}
              onCancel={close}
              onSave={async (draft, expected) => {
                setFeedback(null);
                if (
                  !editor.original &&
                  providers.some(
                    (provider) => provider.name.toLowerCase() === draft.name.trim().toLowerCase(),
                  )
                ) {
                  setFeedback('com_ai_provider_duplicate_name');
                  return;
                }
                try {
                  await write.mutateAsync(
                    buildModelProviderWrite(draft, expected, editor.original),
                  );
                  if (!editor.original && draft.modelConnection === 'ollama')
                    beginInstall(
                      draft.name.trim(),
                      draft.models.map((model) => model.id.trim()),
                    );
                } catch {
                  /* The mutation displays the safe configuration error. */
                }
              }}
            />
          )}
          {removing && (
            <div className="flex justify-end gap-2 px-5 py-4">
              <Button variant="outline" disabled={write.isLoading} onClick={close}>
                {localize('com_ui_cancel')}
              </Button>
              <Button
                variant={removing.disabled || removing.remove ? 'destructive' : 'default'}
                disabled={write.isLoading}
                onClick={() =>
                  write.mutate(
                    removing.remove
                      ? buildModelRemoveWrite(removing.provider, removing.model, removing.revision)
                      : buildModelDisableWrite(
                          removing.provider,
                          removing.model,
                          removing.disabled,
                          removing.revision,
                        ),
                  )
                }
              >
                {localize(dialogTitle)}
              </Button>
            </div>
          )}
        </OGDialogContent>
      </OGDialog>
    </section>
  );
}
