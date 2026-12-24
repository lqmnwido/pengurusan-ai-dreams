import { PermissionBits } from 'librechat-data-provider';
import { Input, Label, Textarea, Dropdown, Button } from '@librechat/client';
import type { PipelineStep } from 'librechat-data-provider';
import { useListAgentsQuery } from '~/data-provider';
import { useLocalize } from '~/hooks';

function Agent({
  step,
  change,
}: {
  step: Extract<PipelineStep, { kind: 'agent' }>;
  change: (step: PipelineStep) => void;
}) {
  const localize = useLocalize();
  const agents = useListAgentsQuery({ requiredPermission: PermissionBits.VIEW });
  const choices = agents.data?.data ?? [];
  const missing = step.agentId && !choices.some((agent) => agent.id === step.agentId);
  return (
    <div className="space-y-3 sm:col-span-2">
      <Label id={`${step.id}-agent-label`}>{localize('com_ai_service_choose_agent')}</Label>
      <Dropdown
        aria-labelledby={`${step.id}-agent-label`}
        variant="field"
        searchable
        value={step.agentId}
        ariaLabel={localize('com_ai_service_choose_agent')}
        placeholder={localize('com_ai_service_choose_agent')}
        searchPlaceholder={localize('com_workspace_search_agents')}
        searchEmptyText={localize('com_workspace_no_options')}
        options={[
          { value: '', label: localize('com_ai_service_choose_agent') },
          ...choices.map((agent) => ({ value: agent.id, label: agent.name || agent.id })),
          ...(missing
            ? [{ value: step.agentId, label: localize('com_pipeline_missing_agent') }]
            : []),
        ]}
        onChange={(agentId: string) => change({ ...step, agentId })}
      />
      {agents.isLoading && (
        <p role="status" className="text-text-secondary text-sm">
          {localize('com_ui_loading')}
        </p>
      )}
      {agents.isError && (
        <div role="alert" className="text-sm">
          <p>{localize('com_pipeline_agents_error')}</p>
          <Button type="button" variant="ghost" size="sm" onClick={() => void agents.refetch()}>
            {localize('com_ui_retry')}
          </Button>
        </div>
      )}
      {missing && !agents.isLoading && !agents.isError && (
        <p role="status" className="text-text-secondary text-sm">
          {localize('com_pipeline_missing_agent')}
        </p>
      )}
      <Label htmlFor={`${step.id}-instructions`}>{localize('com_pipeline_instructions')}</Label>
      <Textarea
        id={`${step.id}-instructions`}
        maxLength={8000}
        value={step.instructions}
        onChange={(event) => change({ ...step, instructions: event.target.value })}
      />
    </div>
  );
}

export default function Step({
  step,
  change,
}: {
  step: PipelineStep;
  change: (step: PipelineStep) => void;
}) {
  const localize = useLocalize();
  const field = (
    key: string,
    label: string,
    value: string | number,
    write: (value: string) => void,
    type = 'text',
    min?: number,
    max?: number,
  ) => (
    <div className="space-y-1">
      <Label htmlFor={`${step.id}-${key}`}>{label}</Label>
      <Input
        id={`${step.id}-${key}`}
        type={type}
        min={min}
        max={max}
        maxLength={key === 'name' ? 120 : 200}
        value={value}
        onChange={(event) => write(event.target.value)}
      />
    </div>
  );
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        {field('name', localize('com_pipeline_step_name'), step.name, (name) =>
          change({ ...step, name }),
        )}
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor={step.id + '-description'}>
          {localize('com_pipeline_step_description')}
        </Label>
        <Textarea
          id={step.id + '-description'}
          maxLength={4000}
          value={step.description ?? ''}
          onChange={(event) => change({ ...step, description: event.target.value })}
        />
      </div>
      {step.kind === 'model' && (
        <div className="sm:col-span-2">
          <Label htmlFor={step.id + '-instructions'}>{localize('com_pipeline_instructions')}</Label>
          <Textarea
            id={step.id + '-instructions'}
            maxLength={8000}
            value={step.instructions}
            onChange={(event) => change({ ...step, instructions: event.target.value })}
          />
        </div>
      )}
      {step.kind === 'normalize' && (
        <>
          {field(
            'sampleRate',
            localize('com_pipeline_sample_rate'),
            step.sampleRate,
            (value) => change({ ...step, sampleRate: Number(value) }),
            'number',
            8000,
            192000,
          )}
          {field(
            'channels',
            localize('com_pipeline_channels'),
            step.channels,
            (value) => change({ ...step, channels: Number(value) }),
            'number',
            1,
            2,
          )}
        </>
      )}
      {step.kind === 'chunk' && (
        <>
          {field(
            'seconds',
            localize('com_pipeline_chunk_seconds'),
            step.seconds,
            (value) => change({ ...step, seconds: Number(value) }),
            'number',
            1,
            86400,
          )}
          {field(
            'overlap',
            localize('com_pipeline_overlap'),
            step.overlap,
            (value) => change({ ...step, overlap: Number(value) }),
            'number',
            0,
            Math.min(3600, step.seconds - 1),
          )}
        </>
      )}
      {(step.kind === 'transcribe' || step.kind === 'diarize') &&
        field('model', localize('com_pipeline_model'), step.model, (model) =>
          change({ ...step, model }),
        )}
      {step.kind === 'transcribe' &&
        field('language', localize('com_pipeline_language'), step.language, (language) =>
          change({ ...step, language }),
        )}
      {step.kind === 'diarize' &&
        field(
          'speakers',
          localize('com_pipeline_speakers'),
          step.speakers,
          (value) => change({ ...step, speakers: Number(value) }),
          'number',
          0,
          100,
        )}
      {step.kind === 'agent' && <Agent step={step} change={change} />}
    </div>
  );
}
