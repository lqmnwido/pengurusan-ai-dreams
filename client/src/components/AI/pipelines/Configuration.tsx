import { useMemo } from 'react';
import { atom, useAtom } from 'jotai';
import { Link } from 'react-router-dom';
import { Button, Input, Checkbox, Label } from '@librechat/client';
import { EModelEndpoint, PermissionTypes, Permissions } from 'librechat-data-provider';
import type { PipelineStep } from 'librechat-data-provider';
import { useAvailableToolsQuery, useMCPToolsQuery } from '~/data-provider';
import { useHasAccess, useLocalize } from '~/hooks';
import ModelSelect from '../workspace/ModelSelect';

export default function Configuration({
  step,
  change,
  maxTools,
}: {
  step: PipelineStep;
  change: (patch: Partial<NonNullable<PipelineStep['configuration']>>) => void;
  maxTools: number;
}) {
  const value = step.configuration ?? { model: null, tools: [] };
  const localize = useLocalize();
  const search = useMemo(() => atom(''), []);
  const [query, setQuery] = useAtom(search);
  const canMcp = useHasAccess({
    permissionType: PermissionTypes.MCP_SERVERS,
    permission: Permissions.USE,
  });
  const regular = useAvailableToolsQuery(EModelEndpoint.agents);
  const mcp = useMCPToolsQuery({ enabled: canMcp });
  const choices = new Map(
    (regular.data ?? []).map((tool) => [
      tool.pluginKey,
      { id: tool.pluginKey, name: tool.name, description: tool.description ?? '' },
    ]),
  );
  for (const [server, entry] of Object.entries(mcp.data?.servers ?? {})) {
    for (const tool of entry.tools)
      choices.set(tool.pluginKey, {
        id: tool.pluginKey,
        name: `${server} / ${tool.name}`,
        description: tool.description ?? '',
      });
  }
  for (const id of value.tools)
    if (!choices.has(id))
      choices.set(id, { id, name: id, description: localize('com_pipeline_tool_unavailable') });
  const visible = [...choices.values()].filter((tool) =>
    `${tool.name} ${tool.description}`
      .toLocaleLowerCase()
      .includes(query.trim().toLocaleLowerCase()),
  );
  return (
    <aside className="border-border-light bg-surface-secondary space-y-6 rounded-xl border p-4">
      <div className="space-y-1">
        <h3 className="font-semibold">{localize('com_pipeline_configuration')}</h3>
        <p className="text-text-secondary text-xs leading-relaxed">
          {localize('com_pipeline_configuration_help')}
        </p>
      </div>
      <ModelSelect
        id={step.id + '-model'}
        label={localize('com_pipeline_default_model')}
        value={value.model}
        change={(model) => change({ model })}
      />
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold">{localize('com_pipeline_tools')}</h3>
          <span className="text-text-secondary text-xs tabular-nums">{value.tools.length}</span>
        </div>
        <Input
          type="search"
          value={query}
          aria-label={localize('com_pipeline_search_tools')}
          placeholder={localize('com_pipeline_search_tools')}
          onChange={(event) => setQuery(event.target.value)}
        />
        {(regular.isLoading || (canMcp && mcp.isLoading)) && (
          <p role="status" className="text-text-secondary text-xs">
            {localize('com_ui_loading')}
          </p>
        )}
        {(regular.isError || (canMcp && mcp.isError)) && (
          <div role="alert" className="space-y-2 text-sm">
            <p>{localize('com_pipeline_tools_error')}</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void regular.refetch();
                if (canMcp) void mcp.refetch();
              }}
            >
              {localize('com_ui_retry')}
            </Button>
          </div>
        )}
        <div className="max-h-60 space-y-1 overflow-y-auto">
          {visible.map((tool) => (
            <div key={tool.id}>
              <Label variant="option">
                <span className="hover:bg-surface-hover flex cursor-pointer items-start gap-3 rounded-lg p-2">
                  <Checkbox
                    aria-label={tool.name}
                    disabled={!value.tools.includes(tool.id) && value.tools.length >= maxTools}
                    checked={value.tools.includes(tool.id)}
                    onCheckedChange={(checked) =>
                      change({
                        tools:
                          checked === true
                            ? [...value.tools, tool.id]
                            : value.tools.filter((id) => id !== tool.id),
                      })
                    }
                  />
                  <span className="min-w-0 space-y-1">
                    <span className="block text-sm font-medium break-words">{tool.name}</span>
                    {tool.description && (
                      <span className="text-text-secondary line-clamp-2 block text-xs">
                        {tool.description}
                      </span>
                    )}
                  </span>
                </span>
              </Label>
            </div>
          ))}
        </div>
        {!regular.isLoading && !visible.length && (
          <p className="text-text-secondary text-sm">{localize('com_pipeline_no_tools')}</p>
        )}
        <Button asChild variant="ghost" size="sm">
          <Link to="/ai/configuration/tools">{localize('com_ai_tools')}</Link>
        </Button>
      </section>
    </aside>
  );
}
