import { Link, useSearchParams } from 'react-router-dom';
import { PermissionBits } from 'librechat-data-provider';
import { Button, Label, Spinner, Dropdown } from '@librechat/client';
import { useGetAgentByIdQuery, useListAgentsQuery } from '~/data-provider';
import Heading from './workspace/Heading';
import { TestPanel } from './Playground';
import { useLocalize } from '~/hooks';

export default function AgentTest({ serviceCreation = false }: { serviceCreation?: boolean }) {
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
    <section className="text-text-primary space-y-5">
      <div className="space-y-5">
        <Heading
          title={localize('com_agent_test_title')}
          description={localize('com_agent_test_note')}
        >
          <div className="w-full min-w-0 space-y-1 sm:w-72">
            <Label id="test-agent-label">{localize('com_ai_service_choose_agent')}</Label>
            <Dropdown
              variant="field"
              searchable
              sameWidth
              aria-labelledby="test-agent-label"
              ariaLabel={localize('com_ai_service_choose_agent')}
              placeholder={localize('com_ai_service_choose_agent')}
              searchPlaceholder={localize('com_workspace_search_agents')}
              searchEmptyText={localize('com_workspace_no_options')}
              disabled={agents.isLoading || !choices.length}
              value={selected?.id ?? ''}
              options={[
                { value: '', label: localize('com_ai_service_choose_agent') },
                ...choices.map((item) => ({ value: item.id, label: item.name || item.id })),
              ]}
              onChange={(value) => setParams(value ? { agent: value } : {})}
            />
          </div>
        </Heading>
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
            <nav
              aria-label={localize('com_workspace_agent_actions')}
              className="flex flex-wrap gap-2"
            >
              <Button variant="outline" size="sm" asChild>
                <Link
                  to={`/ai/configuration/pipelines?${new URLSearchParams({ agent: agent.id })}`}
                >
                  {localize('com_workspace_agent_pipeline')}
                </Link>
              </Button>
              {serviceCreation && (
                <Button variant="outline" size="sm" asChild>
                  <Link
                    to={`/ai/configuration/services?${new URLSearchParams({ agent: agent.id })}`}
                  >
                    {localize('com_workspace_agent_service')}
                  </Link>
                </Button>
              )}
            </nav>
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
