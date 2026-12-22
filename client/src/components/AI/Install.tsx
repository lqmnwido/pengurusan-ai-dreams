import { Button, Progress } from '@librechat/client';
import { ModelInstallError } from 'librechat-data-provider';
import type { ModelInstallProgress } from 'librechat-data-provider';
import type { TranslationKeys } from '~/hooks';
import { useLocalize } from '~/hooks';

const errorLabels: Record<ModelInstallError['code'], TranslationKeys> = {
  MODEL_INSTALL_FORBIDDEN: 'com_ai_install_forbidden',
  MODEL_INSTALL_DISABLED: 'com_ai_install_disabled',
  MODEL_INSTALL_UNSUPPORTED: 'com_ai_install_unsupported',
  MODEL_INSTALL_BUSY: 'com_ai_install_busy',
  MODEL_INSTALL_NOT_FOUND: 'com_ai_install_not_found',
  MODEL_INSTALL_AUTH: 'com_ai_install_auth',
  MODEL_INSTALL_UNAVAILABLE: 'com_ai_install_unavailable',
  MODEL_INSTALL_INVALID_RESPONSE: 'com_ai_install_failed',
  MODEL_INSTALL_VERIFY_FAILED: 'com_ai_install_verify_failed',
  MODEL_INSTALL_FAILED: 'com_ai_install_failed',
  MODEL_INSTALL_CANCELLED: 'com_ai_install_cancelled',
  MODEL_INSTALL_TIMEOUT: 'com_ai_install_timeout',
};
export type Installation = {
  connection: string;
  models: string[];
  index: number;
  progress: ModelInstallProgress;
  done: boolean;
};
export default function Install({
  state,
  error,
  busy,
  onRetry,
  onClose,
}: {
  state: Installation;
  error: unknown;
  busy: boolean;
  onRetry: () => void;
  onClose: () => void;
}) {
  const localize = useLocalize();
  let percent = 0;
  if (state.progress.total)
    percent = Math.min(99, Math.floor((state.progress.completed / state.progress.total) * 100));
  if (state.done) percent = 100;

  let stage: TranslationKeys = 'com_ai_install_downloading';
  if (state.progress.stage === 'checking') stage = 'com_ai_install_checking';
  if (state.progress.stage === 'verifying') stage = 'com_ai_install_verifying';
  let closeLabel: TranslationKeys = 'com_ui_close';
  if (busy) closeLabel = 'com_ai_install_cancel';
  if (state.done) closeLabel = 'com_ui_done';

  return (
    <div className="space-y-5 px-5 py-4">
      <div>
        <code className="block text-sm break-all">{state.models[state.index]}</code>
        <p className="text-text-secondary mt-1 text-xs">
          {state.connection} ·{' '}
          {localize('com_ai_install_model_count', {
            current: state.index + 1,
            total: state.models.length,
          })}
        </p>
      </div>
      <div role="status" aria-live="polite" className="space-y-2">
        <p className="text-sm">{localize(state.done ? 'com_ai_install_complete' : stage)}</p>
        <Progress value={percent} aria-label={localize('com_ai_install_progress')} />
        {state.progress.total > 0 && (
          <p className="text-text-secondary text-xs">
            {localize('com_ai_install_bytes', {
              completed: Math.round(state.progress.completed / 1048576),
              total: Math.round(state.progress.total / 1048576),
            })}
          </p>
        )}
      </div>
      {!!error && (
        <p role="alert" className="text-text-destructive text-sm">
          {localize(
            error instanceof ModelInstallError ? errorLabels[error.code] : 'com_ai_install_failed',
          )}
        </p>
      )}
      <div className="flex justify-end gap-2">
        {!!error && !busy && (
          <Button variant="outline" onClick={onRetry}>
            {localize('com_ui_retry')}
          </Button>
        )}
        <Button variant={state.done ? 'default' : 'outline'} onClick={onClose}>
          {localize(closeLabel)}
        </Button>
      </div>
    </div>
  );
}
