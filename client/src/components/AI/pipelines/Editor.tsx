import { useMemo } from 'react';
import { isAxiosError } from 'axios';
import { atom, useAtom } from 'jotai';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Input, Label, Textarea, Spinner } from '@librechat/client';
import { dataService, pipelineInputSchema, QueryKeys, MutationKeys } from 'librechat-data-provider';
import type { Pipeline, PipelineInput, PipelineStep } from 'librechat-data-provider';
import { createStep, stepLabels } from './steps';
import Configuration from './Configuration';
import Confirm from '../library/Confirm';
import { useLocalize } from '~/hooks';
import Step from './Step';

export default function Editor({
  record,
  initialAgentId = '',
  maxSteps,
  maxTools = 200,
  close,
  saved,
}: {
  record: Pipeline | null;
  initialAgentId?: string;
  maxSteps: number;
  maxTools?: number;
  close: () => void;
  saved: () => void;
}) {
  const localize = useLocalize();
  const client = useQueryClient();
  const initial = useMemo<PipelineInput>(() => {
    if (record)
      return {
        name: record.name,
        description: record.description,
        steps: record.steps,
      };
    const steps: PipelineStep[] = initialAgentId
      ? [createStep(localize(stepLabels.agent), initialAgentId)]
      : [];
    return { name: '', description: '', steps };
  }, [record, localize, initialAgentId]);
  const state = useMemo(
    () =>
      atom<{ form: PipelineInput; discard: boolean }>({
        form: initial,
        discard: false,
      }),
    [initial],
  );
  const [{ form, discard }, setState] = useAtom(state);
  const patch = (values: Partial<PipelineInput>) =>
    setState((current) => ({ ...current, form: { ...current.form, ...values } }));
  const write = useMutation(
    [MutationKeys.pipelineSave],
    (input: PipelineInput) => dataService.savePipeline(input, record ?? undefined),
    {
      onSuccess: () => {
        void client.invalidateQueries([QueryKeys.pipelines]);
        saved();
      },
      onError: () => {
        void client.invalidateQueries([QueryKeys.pipelines]);
      },
    },
  );
  const valid =
    pipelineInputSchema.safeParse(form).success &&
    form.steps.length <= maxSteps &&
    form.steps.every((step) => (step.configuration?.tools.length ?? 0) <= maxTools);
  const conflict = isAxiosError(write.error) && write.error.response?.status === 409;
  const errorCode = isAxiosError(write.error) ? write.error.response?.data?.code : undefined;
  let errorKey: 'com_pipeline_conflict' | 'com_pipeline_limit_error' | 'com_pipeline_save_error' =
    'com_pipeline_save_error';
  if (conflict) errorKey = 'com_pipeline_conflict';
  else if (errorCode === 'PIPELINE_TOO_MANY_STEPS') errorKey = 'com_pipeline_limit_error';
  const move = (index: number, delta: number) => {
    const steps = [...form.steps];
    [steps[index], steps[index + delta]] = [steps[index + delta], steps[index]];
    patch({ steps });
  };
  return (
    <form
      className="w-full space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid && !write.isLoading) write.mutate(form);
      }}
    >
      <header className="border-border-light bg-surface-primary sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b py-3">
        <h2 className="text-lg font-semibold">
          {localize(record ? 'com_pipeline_edit' : 'com_pipeline_create')}
        </h2>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={write.isLoading}
            onClick={() => {
              if (JSON.stringify(form) === JSON.stringify(initial)) close();
              else setState((current) => ({ ...current, discard: true }));
            }}
          >
            {localize('com_ui_cancel')}
          </Button>
          <Button type="submit" disabled={!valid || write.isLoading}>
            {write.isLoading ? (
              <span className="flex items-center gap-2">
                <Spinner size={16} />
                {localize('com_ui_saving')}
              </span>
            ) : (
              localize('com_ui_save')
            )}
          </Button>
        </div>
      </header>
      <p className="text-text-secondary text-sm">{localize('com_pipeline_draft_note')}</p>
      {write.isError && (
        <p role="alert" className="text-sm">
          {localize(errorKey)}
        </p>
      )}
      <fieldset disabled={write.isLoading} className="min-w-0 space-y-5">
        <div className="border-border-light bg-surface-secondary space-y-3 rounded-xl border p-4">
          <div className="space-y-1">
            <Label htmlFor="pipeline-name">{localize('com_ui_name')}</Label>
            <Input
              id="pipeline-name"
              required
              maxLength={200}
              value={form.name}
              onChange={(event) => patch({ name: event.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="pipeline-description">{localize('com_ui_description')}</Label>
            <Textarea
              id="pipeline-description"
              maxLength={4000}
              value={form.description}
              onChange={(event) => patch({ description: event.target.value })}
            />
          </div>
        </div>

        <div className="min-w-0 space-y-5">
          <div className="space-y-1">
            <h3 className="font-semibold">{localize('com_pipeline_steps')}</h3>
            <p className="text-text-secondary text-sm">{localize('com_pipeline_step_help')}</p>
          </div>
          {!form.steps.length && (
            <p
              role="status"
              className="border-border-light text-text-secondary rounded-xl border border-dashed p-6 text-center text-sm"
            >
              {localize('com_pipeline_no_steps')}
            </p>
          )}
          <ol aria-label={localize('com_pipeline_steps')} className="space-y-4">
            {form.steps.map((step, index) => (
              <li key={step.id} className="border-border-light space-y-3 rounded-xl border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="flex items-center gap-3 font-medium">
                    <span className="bg-surface-secondary flex h-7 w-7 items-center justify-center rounded-full text-sm">
                      {index + 1}
                    </span>
                    <span className="break-words">
                      {step.name || localize(stepLabels[step.kind])}
                    </span>
                  </h4>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={localize('com_pipeline_move_up', { name: step.name })}
                      disabled={index === 0 || write.isLoading}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUp size={16} aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={localize('com_pipeline_move_down', { name: step.name })}
                      disabled={index === form.steps.length - 1 || write.isLoading}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown size={16} aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={localize('com_pipeline_remove_step', { name: step.name })}
                      onClick={() =>
                        patch({ steps: form.steps.filter((item) => item.id !== step.id) })
                      }
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </Button>
                  </div>
                </div>
                <div className="grid items-start gap-4 lg:grid-cols-2">
                  <Step
                    step={step}
                    change={(replacement) =>
                      patch({
                        steps: form.steps.map((item) => (item.id === step.id ? replacement : item)),
                      })
                    }
                  />
                  <Configuration
                    step={step}
                    maxTools={maxTools}
                    change={(values) =>
                      patch({
                        steps: form.steps.map((item) =>
                          item.id === step.id
                            ? {
                                ...item,
                                configuration: {
                                  model: null,
                                  tools: [],
                                  ...item.configuration,
                                  ...values,
                                },
                              }
                            : item,
                        ),
                      })
                    }
                  />
                </div>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap items-end gap-3">
            <Button
              type="button"
              variant="outline"
              disabled={form.steps.length >= maxSteps}
              onClick={() =>
                patch({
                  steps: [
                    ...form.steps,
                    createStep(
                      localize('com_pipeline_step_number', { number: form.steps.length + 1 }),
                    ),
                  ],
                })
              }
            >
              <span className="flex items-center gap-2">
                <Plus size={16} aria-hidden="true" />
                {localize('com_pipeline_add_step')}
              </span>
            </Button>
            <p role="status" className="text-text-secondary text-sm">
              {localize('com_pipeline_step_limit', { count: form.steps.length, limit: maxSteps })}
            </p>
          </div>
          {!valid && form.steps.length > 0 && (
            <p className="text-text-secondary text-sm">{localize('com_pipeline_validation')}</p>
          )}
        </div>
      </fieldset>
      {discard && (
        <Confirm
          title={localize('com_pipeline_discard')}
          description={localize('com_pipeline_discard_help')}
          subject={form.name}
          pending={false}
          close={() => setState((current) => ({ ...current, discard: false }))}
          confirm={close}
        />
      )}
    </form>
  );
}
