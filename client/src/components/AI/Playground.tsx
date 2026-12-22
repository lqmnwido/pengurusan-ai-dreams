import { useEffect, useRef, useState } from 'react';
import { v4 } from 'uuid';
import copy from 'copy-to-clipboard';
import { isAxiosError } from 'axios';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { Button, Spinner } from '@librechat/client';
import { dataService, MutationKeys } from 'librechat-data-provider';
import {
  ArrowLeft,
  FlaskConical,
  Play,
  Square,
  ShieldCheck,
  Copy,
  Check,
  Clock3,
  FileText,
} from 'lucide-react';
import { SaveResult } from './Results';
import { useLocalize } from '~/hooks';

function Generating() {
  const localize = useLocalize();
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const timer = window.setInterval(() => {
      setSeconds(Math.floor((performance.now() - start) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div className="flex flex-col items-center gap-2">
      <div role="status" className="flex items-center justify-center gap-2 font-medium">
        <Spinner className="shrink-0" size={20} />
        <span>{localize('com_test_running')}</span>
      </div>
      <span role="timer" aria-live="off" className="text-text-secondary text-xs tabular-nums">
        {String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}
      </span>
    </div>
  );
}

function CopyOutput({ output }: { output: string }) {
  const localize = useLocalize();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  const Icon = copied ? Check : Copy;
  return (
    <Button type="button" size="sm" variant="ghost" onClick={() => setCopied(copy(output))}>
      <Icon aria-hidden className="me-2 size-4" />
      {localize(copied ? 'com_ui_copied' : 'com_ui_copy')}
    </Button>
  );
}

export default function Playground({ endpoint, model }: { endpoint: string; model: string }) {
  const localize = useLocalize();
  return (
    <section className="bg-surface-secondary text-text-primary h-full overflow-auto">
      <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-7">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-text-secondary flex items-center gap-2 text-sm">
              <FlaskConical aria-hidden className="size-4" />
              {localize('com_ai_playground')} · {endpoint}
            </p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight break-all">{model}</h2>
          </div>
          <Button asChild variant="outline">
            <Link to="/ai/testing/playground">
              <ArrowLeft aria-hidden className="me-2 size-4" />
              {localize('com_test_change')}
            </Link>
          </Button>
        </header>
        <TestPanel endpoint={endpoint} model={model} />
      </div>
    </section>
  );
}

type Target = { agentId: string } | { endpoint: string; model: string };

export function TestPanel(target: Target) {
  const localize = useLocalize();
  const isAgent = 'agentId' in target;
  const unavailable = isAgent ? 'com_agent_test_unavailable' : 'com_test_unavailable';
  const [prompt, setPrompt] = useState('');
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const test = useMutation(
    [isAgent ? MutationKeys.agentPlayground : MutationKeys.playground],
    async () => {
      const controller = new AbortController();
      active.current = controller;
      try {
        const result = isAgent
          ? await dataService.testAgent(target.agentId, prompt, controller.signal)
          : await dataService.testModel({ ...target, prompt }, controller.signal);
        return controller.signal.aborted ? null : { ...result, inputPrompt: prompt, localId: v4() };
      } catch (error) {
        if (controller.signal.aborted) return null;
        // Axios errors retain the request body. Keep only a safe status in mutation state.
        throw new Error(
          isAxiosError(error) && [403, 404].includes(error.response?.status ?? 0)
            ? 'unavailable'
            : 'failed',
        );
      } finally {
        if (active.current === controller) active.current = null;
      }
    },
    { cacheTime: 0, retry: false, networkMode: 'always' },
  );
  const clear = () => {
    active.current?.abort();
    test.reset();
    setPrompt('');
  };
  return (
    <>
      <p className="text-text-secondary flex items-start gap-2 text-sm">
        <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0" />
        {localize('com_test_privacy')}
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        <form
          className="border-border-light bg-surface-primary flex min-w-0 flex-col rounded-2xl border"
          onSubmit={(event) => {
            event.preventDefault();
            if (prompt.trim() && !test.isLoading) test.mutate();
          }}
        >
          <label
            htmlFor="test-input"
            className="border-border-light border-b px-5 py-4 font-semibold"
          >
            {localize('com_test_input')}
          </label>
          <textarea
            id="test-input"
            autoComplete="off"
            spellCheck={false}
            readOnly={test.isLoading}
            value={prompt}
            onChange={(event) => {
              setPrompt(event.target.value);
              if (!test.isIdle) test.reset();
            }}
            placeholder={localize(isAgent ? 'com_agent_test_placeholder' : 'com_test_placeholder')}
            className="placeholder:text-text-secondary min-h-56 flex-1 resize-y bg-transparent p-5 text-sm leading-relaxed lg:min-h-80"
          />
          <footer className="border-border-light flex flex-wrap justify-between gap-3 border-t p-4">
            <Button type="button" variant="ghost" onClick={clear} disabled={!prompt && test.isIdle}>
              {localize('com_ui_clear')}
            </Button>
            {test.isLoading ? (
              <Button type="button" variant="outline" onClick={() => active.current?.abort()}>
                <Square aria-hidden className="me-2 size-4" />
                {localize('com_ui_stop')}
              </Button>
            ) : (
              <Button type="submit" disabled={!prompt.trim()}>
                <Play aria-hidden className="me-2 size-4" />
                {localize(test.isError ? 'com_ui_retry' : 'com_ai_test_model')}
              </Button>
            )}
          </footer>
        </form>
        <section className="border-border-light bg-surface-primary flex min-w-0 flex-col rounded-2xl border">
          <header className="border-border-light flex min-h-14 flex-wrap items-center justify-between gap-2 border-b px-5 py-2">
            <h3 className="font-semibold">
              {localize(isAgent ? 'com_agent_test_output' : 'com_test_output')}
            </h3>
            {test.data && <CopyOutput output={test.data.output} />}
          </header>
          <div className="flex min-h-40 min-w-0 flex-1 flex-col justify-center p-5 text-center text-sm leading-relaxed">
            {test.isLoading && <Generating />}
            {test.isError && (
              <p role="alert">
                {localize(
                  test.error instanceof Error && test.error.message === 'unavailable'
                    ? unavailable
                    : 'com_test_failed',
                )}
              </p>
            )}
            {test.data && (
              <div
                dir="auto"
                role="region"
                aria-label={localize(isAgent ? 'com_agent_test_output' : 'com_test_output')}
                tabIndex={0}
                className="max-h-[55vh] flex-1 overflow-auto text-start text-base leading-7 break-words whitespace-pre-wrap"
              >
                {test.data.output}
              </div>
            )}
            {(test.isIdle || (test.isSuccess && !test.data)) && (
              <p role="status" className="text-text-secondary flex flex-col items-center gap-3">
                <FileText aria-hidden className="size-6" />
                {localize(test.isSuccess ? 'com_test_stopped' : 'com_test_empty')}
              </p>
            )}
          </div>
          {test.data && (
            <footer
              role="status"
              className="border-border-light text-text-secondary flex flex-wrap items-center justify-between gap-3 border-t p-5 text-sm tabular-nums"
            >
              <span className="flex items-center gap-2">
                <Clock3 aria-hidden className="size-4" />
                {localize('com_test_elapsed', { ms: test.data.elapsedMs })}
              </span>
              {test.data.tokens != null && (
                <span>
                  {localize('com_activity_total_tokens')} · {test.data.tokens.toLocaleString()}
                </span>
              )}
            </footer>
          )}
        </section>
      </div>
      {test.data && (
        <SaveResult key={test.data.localId} result={test.data} prompt={test.data.inputPrompt} />
      )}
    </>
  );
}
