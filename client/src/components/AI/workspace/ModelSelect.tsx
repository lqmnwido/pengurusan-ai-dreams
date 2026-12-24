import { Dropdown, Label, Button } from '@librechat/client';
import type { PipelineModel } from 'librechat-data-provider';
import { useModelCatalog } from '~/data-provider/Endpoints/models';
import { useLocalize } from '~/hooks';

export default function ModelSelect({
  value,
  change,
  id,
  label,
}: {
  value: PipelineModel | null;
  change: (value: PipelineModel | null) => void;
  id: string;
  label: string;
}) {
  const localize = useLocalize();
  const catalog = useModelCatalog(undefined, { eager: true });
  const choices = Object.entries(catalog.data ?? {}).flatMap(([provider, models]) =>
    (models ?? []).map((model) => ({
      key: JSON.stringify([provider, model]),
      provider,
      model,
      label: `${provider} / ${model}`,
    })),
  );
  const selected = value ? JSON.stringify([value.provider, value.model]) : '';
  const options = choices.map((choice) => ({ value: choice.key, label: choice.label }));
  if (value && !choices.some((choice) => choice.key === selected))
    options.unshift({ value: selected, label: `${value.provider} / ${value.model}` });
  return (
    <div className="space-y-2">
      <Label id={`${id}-label`}>{label}</Label>
      <Dropdown
        variant="field"
        searchable
        sameWidth
        value={selected}
        aria-labelledby={`${id}-label`}
        placeholder={localize('com_agents_select_model')}
        searchPlaceholder={localize('com_ai_search_models')}
        searchEmptyText={localize('com_workspace_no_options')}
        options={[{ value: '', label: localize('com_agents_select_model') }, ...options]}
        onChange={(key) => {
          const choice = choices.find((item) => item.key === key);
          if (!key) change(null);
          else if (choice) change({ provider: choice.provider, model: choice.model });
        }}
      />
      {catalog.isLoading && (
        <p role="status" className="text-text-secondary text-xs">
          {localize('com_ui_loading')}
        </p>
      )}
      {catalog.isError && (
        <div role="alert" className="space-y-2 text-sm">
          <p>{localize('com_ai_models_error')}</p>
          <Button variant="outline" size="sm" onClick={() => void catalog.refetch()}>
            {localize('com_ui_retry')}
          </Button>
        </div>
      )}
    </div>
  );
}
