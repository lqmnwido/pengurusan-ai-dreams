import { useSearchParams } from 'react-router-dom';
import { PermissionBits } from 'librechat-data-provider';
import { Button, Label, Spinner } from '@librechat/client';
import { useGetAgentByIdQuery, useListAgentsQuery } from '~/data-provider';
import { TestPanel } from './Playground';
import { useLocalize } from '~/hooks';

export default function AgentTest() {
  const localize = useLocalize();
  const [params, setParams] = useSearchParams();
  const agents = useListAgentsQuery({ requiredPermission: PermissionBits.VIEW });
  const choices = agents.data?.data ?? [];
  const selected = choices.find((agent) => agent.id === params.get('agent'));
  const details = useGetAgentByIdQuery(selected?.id);
  const agent = details.data;
  const loading = agents.isLoading || (selected && details.isLoading);
  const failed = agents.isError || (selected && details.isError);
  return (
    <section className="bg-surface-secondary text-text-primary h-full overflow-auto">
      <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-7">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl font-semibold tracking-tight">
              {localize('com_agent_test_title')}
            </h2>
            <p className="text-text-secondary text-sm">{localize('com_agent_test_note')}</p>
          </div>
          <div className="w-full min-w-0 space-y-1 sm:w-80">
            <Label htmlFor="test-agent">{localize('com_ai_service_choose_agent')}</Label>
            <select
              id="test-agent"
              className="border-border-light bg-surface-primary text-text-primary w-full rounded-lg border px-3 py-2 text-sm"
              disabled={!choices.length}
              value={selected?.id ?? ''}
              onChange={(event) =>
                setParams(event.target.value ? { agent: event.target.value } : {})
              }
            >
              <option value="">{localize('com_ai_service_choose_agent')}</option>
              {choices.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name || item.id}
                </option>
              ))}
            </select>
          </div>
        </header>
        {loading && (
          <div role="status" className="flex items-center justify-center gap-2 p-6">
            <Spinner className="shrink-0" size={20} />
            {localize('com_ui_loading')}
          </div>
        )}
        {failed && (
          <div role="alert" className="space-y-3">
            <p>{localize('com_agent_test_error')}</p>
            <Button
              variant="outline"
              onClick={() => void (agents.isError ? agents.refetch() : details.refetch())}
            >
              {localize('com_ui_retry')}
            </Button>
          </div>
        )}
        {!loading && !failed && !choices.length && (
          <p role="status">{localize('com_ai_services_empty')}</p>
        )}
        {selected && agent && agent.id === selected.id && !failed && (
          <>
            <div className="border-border-light bg-surface-primary flex flex-wrap items-center justify-between gap-4 rounded-xl border p-5">
              <div className="min-w-0 flex-1 break-words">
                <h3 className="font-semibold">{agent.name || agent.id}</h3>
                {agent.description && (
                  <p className="text-text-secondary mt-1 text-sm">{agent.description}</p>
                )}
              </div>
              <div className="min-w-0 text-sm break-words">
                <div className="text-text-secondary">{agent.provider}</div>
                <code>{agent.model}</code>
              </div>
            </div>
            {agent.model && agent.provider ? (
              <TestPanel key={agent.id} agentId={agent.id} />
            ) : (
              <p role="alert">{localize('com_agent_test_unavailable')}</p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
