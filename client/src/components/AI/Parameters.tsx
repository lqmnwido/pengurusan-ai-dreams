import { useMemo } from 'react';
import { atom, useAtom } from 'jotai';
import { RotateCcw, Save, SlidersHorizontal } from 'lucide-react';
import { tPresetSchema, Permissions, PermissionTypes } from 'librechat-data-provider';
import { Button, Dropdown, EmptyState, Input, Label, Switch } from '@librechat/client';
import type { PipelineModel, SettingDefinition, TPreset } from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks';
import { useGetEndpointsQuery, useGetStartupConfig, useGetPresetsQuery } from '~/data-provider';
import { resolveAgentParameterSettings } from '~/components/SidePanel/Agents/parameters';
import { groupParameters, hasControl } from '~/components/SidePanel/Parameters/groups';
import SaveAsPresetDialog from '~/components/Endpoints/SaveAsPresetDialog';
import { useHasAccess, useLocalize } from '~/hooks';
import ModelSelect from './workspace/ModelSelect';
import Heading from './workspace/Heading';

type ParameterValue = number | string | boolean | string[] | undefined;
const blank = (model: PipelineModel | null): TPreset =>
  tPresetSchema.parse({
    endpoint: model?.provider ?? null,
    model: model?.model ?? null,
    presetId: null,
  });

function Field({
  setting,
  value,
  change,
}: {
  setting: SettingDefinition;
  value: unknown;
  change: (value: ParameterValue) => void;
}) {
  const localize = useLocalize();
  const id = `parameter-${setting.key}`;
  const label = localize((setting.label ?? setting.key) as TranslationKeys);
  let control;
  if (setting.type === 'boolean') {
    control = (
      <Switch
        id={id}
        aria-label={label}
        checked={typeof value === 'boolean' ? value : setting.default === true}
        onCheckedChange={change}
      />
    );
  } else if (setting.options?.length) {
    const mapped = Object.entries(setting.enumMappings ?? {}).find(
      ([, stored]) => stored === value,
    )?.[0];
    const selected =
      mapped ?? (typeof value === 'string' || typeof value === 'number' ? String(value) : '');
    control = (
      <Dropdown
        variant="field"
        ariaLabel={label}
        value={selected}
        placeholder={String(setting.default ?? '')}
        options={[
          { value: '', label: localize('com_parameters_default') },
          ...setting.options.map((option) => ({
            value: option,
            label: localize(option as TranslationKeys),
          })),
        ]}
        onChange={(option) =>
          change(option ? (setting.enumMappings?.[option] ?? option) : undefined)
        }
      />
    );
  } else {
    let text = '';
    if (typeof value === 'string' || typeof value === 'number') text = String(value);
    else if (Array.isArray(value))
      text = value.filter((item): item is string => typeof item === 'string').join(', ');
    control = (
      <Input
        id={id}
        type={setting.type === 'number' ? 'number' : 'text'}
        min={setting.range?.min}
        max={setting.range?.max}
        step={setting.range?.step ?? 'any'}
        value={text}
        placeholder={String(setting.default ?? '')}
        onChange={(event) => {
          const next = event.target.value;
          if (!next) {
            change(undefined);
            return;
          }
          if (setting.type === 'number') {
            change(
              Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : undefined,
            );
            return;
          }
          change(
            setting.type === 'array'
              ? next
                  .split(',')
                  .map((item) => item.trim())
                  .filter(Boolean)
              : next,
          );
        }}
      />
    );
  }
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={setting.options?.length ? undefined : id}>{label}</Label>
      {control}
      {setting.description && (
        <p className="text-text-secondary text-xs leading-relaxed">
          {localize(setting.description as TranslationKeys)}
        </p>
      )}
    </div>
  );
}

export default function Parameters() {
  const localize = useLocalize();
  const endpoints = useGetEndpointsQuery();
  const startup = useGetStartupConfig();
  const presets = useGetPresetsQuery();
  const webSearchAllowed = useHasAccess({
    permissionType: PermissionTypes.WEB_SEARCH,
    permission: Permissions.USE,
  });
  const state = useMemo(() => atom({ draft: blank(null), saving: false }), []);
  const [{ draft, saving }, setState] = useAtom(state);
  const model =
    draft.endpoint && draft.model ? { provider: draft.endpoint, model: draft.model } : null;
  const settings = resolveAgentParameterSettings({
    endpointsConfig: endpoints.data,
    startupConfig: startup.data,
    provider: model?.provider ?? '',
    model: model?.model ?? '',
    webSearchAllowed,
  });
  const groups = groupParameters(settings.visibleParameters.filter(hasControl));
  const select = (model: PipelineModel | null) => setState({ draft: blank(model), saving: false });
  if (startup.data?.interface?.parameters === false)
    return <p role="status">{localize('com_parameters_disabled')}</p>;
  return (
    <section className="space-y-6">
      <Heading
        title={localize('com_ai_parameters')}
        description={localize('com_parameters_description')}
      />
      <div className="grid items-start gap-6 xl:grid-cols-[19rem_minmax(0,1fr)]">
        <aside className="border-border-light bg-surface-secondary space-y-6 rounded-xl border p-4">
          <ModelSelect
            id="parameters-model"
            label={localize('com_ui_model')}
            value={model}
            change={select}
          />
          <section className="border-border-light space-y-3 border-t pt-4">
            <h3 className="text-sm font-semibold">{localize('com_parameters_presets')}</h3>
            {presets.isLoading && (
              <p role="status" className="text-text-secondary text-sm">
                {localize('com_ui_loading')}
              </p>
            )}
            {presets.isError && (
              <div role="alert" className="space-y-2">
                <p>{localize('com_parameters_presets_error')}</p>
                <Button variant="outline" size="sm" onClick={() => void presets.refetch()}>
                  {localize('com_ui_retry')}
                </Button>
              </div>
            )}
            <ul className="space-y-1">
              {presets.data?.map((preset, index) => (
                <li key={preset.presetId ?? index}>
                  <Button
                    variant={
                      draft.presetId && draft.presetId === preset.presetId ? 'secondary' : 'ghost'
                    }
                    size="tile"
                    className="w-full justify-start"
                    onClick={() => setState({ draft: { ...preset }, saving: false })}
                  >
                    <span className="block min-w-0 text-left">
                      <span className="block truncate text-sm font-medium">
                        {preset.title || preset.model}
                      </span>
                      <span className="text-text-secondary block truncate text-xs">
                        {preset.endpoint} / {preset.model}
                      </span>
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
            {!presets.isLoading && !presets.isError && !presets.data?.length && (
              <p className="text-text-secondary text-sm">{localize('com_parameters_no_presets')}</p>
            )}
          </section>
        </aside>
        <div className="min-w-0 space-y-6">
          {!model && (
            <EmptyState
              icon={SlidersHorizontal}
              title={localize('com_parameters_select_model')}
              description={localize('com_parameters_independent')}
            />
          )}
          {model && (
            <>
              <header className="border-border-light flex flex-wrap items-start justify-between gap-3 border-b pb-4">
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold break-words">{model.model}</h3>
                  <p className="text-text-secondary text-sm">{model.provider}</p>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => select(model)}>
                    <span className="flex items-center gap-2">
                      <RotateCcw size={15} aria-hidden="true" />
                      {localize('com_parameters_reset')}
                    </span>
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => setState((current) => ({ ...current, saving: true }))}
                  >
                    <span className="flex items-center gap-2">
                      <Save size={15} aria-hidden="true" />
                      {localize('com_endpoint_save_as_preset')}
                    </span>
                  </Button>
                </div>
              </header>
              <p className="text-text-secondary text-sm">
                {localize('com_parameters_defaults_help')}
              </p>
              {groups.map((group) => (
                <section key={group.id} className="space-y-4">
                  <h3 className="text-sm font-semibold">{localize(group.label)}</h3>
                  <div className="grid gap-5 md:grid-cols-2">
                    {group.settings.map((setting) => (
                      <Field
                        key={`${model.provider}:${model.model}:${setting.key}`}
                        setting={setting}
                        value={draft[setting.key]}
                        change={(value) =>
                          setState((current) => ({
                            ...current,
                            draft: { ...current.draft, [setting.key]: value },
                          }))
                        }
                      />
                    ))}
                  </div>
                </section>
              ))}
              {!groups.length && (
                <p role="status" className="text-text-secondary text-sm">
                  {localize('com_parameters_none')}
                </p>
              )}
            </>
          )}
        </div>
      </div>
      {saving && (
        <SaveAsPresetDialog
          open
          preset={{ ...draft, presetId: null, title: '' }}
          onOpenChange={(next) =>
            setState((current) => ({
              ...current,
              saving: typeof next === 'function' ? next(current.saving) : next,
            }))
          }
        />
      )}
    </section>
  );
}
