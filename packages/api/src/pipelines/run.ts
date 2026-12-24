import {
  pipelineParameters,
  pipelinesConfigSchema,
  ResourceType,
  PermissionBits,
} from 'librechat-data-provider';
import type { PipelineStorage, AppConfig } from '@librechat/data-schemas';
import type { Agent, GraphEdge } from 'librechat-data-provider';
import type {
  InitializeAgentParams,
  initializeAgent,
  InitializedAgent,
  InitializeAgentDbMethods,
} from '../agents/initialize';
import type { ValidateAgentModelParams, validateAgentModel } from '../agents/validation';
import type { DiscoverConnectedAgentsDeps } from '../agents/discovery';

type Dependencies = Pick<DiscoverConnectedAgentsDeps, 'checkPermission' | 'getAgent'> & {
  storage: () => Pick<PipelineStorage, 'get'>;
  validate: typeof validateAgentModel;
};

export async function resolvePipeline(
  params: ValidateAgentModelParams & {
    user: { id: string; tenantId?: string | null; role?: string };
    config?: AppConfig['pipelines'];
  },
  deps: Dependencies,
): Promise<[Agent, ...Agent[]]> {
  const { agent, user, config, ...validation } = params;
  if (!agent) throw new Error('Agent not found');
  const validate = async (candidate: Agent) => {
    const result = await deps.validate({ ...validation, agent: candidate });
    if (!result.isValid) throw new Error(result.error?.message);
    return candidate;
  };
  if (!agent.pipelineId) return [await validate(agent)];
  const limits = pipelinesConfigSchema.parse(config ?? {});
  if (!limits.enabled || !user?.id) throw new Error('PIPELINE_DISABLED');
  const pipeline = await deps
    .storage()
    .get({ ownerId: user.id, tenantId: user.tenantId }, agent.pipelineId);
  if (!pipeline || pipeline.steps.length > limits.maxSteps)
    throw new Error('PIPELINE_SELECTION_UNAVAILABLE');
  const stages = await Promise.all(
    pipeline.steps
      .filter((step) => step.configuration?.model)
      .map(async (step, index) => {
        const config = step.configuration;
        if (!config?.model || config.tools.length > limits.maxTools)
          throw new Error('PIPELINE_INVALID_INPUT');
        let source = agent;
        if (step.kind === 'agent' && step.agentId !== agent.id) {
          const linked = await deps.getAgent({ id: step.agentId });
          if (
            !linked?._id ||
            !(await deps.checkPermission({
              userId: user.id,
              role: user.role,
              resourceId: linked._id,
              resourceType: ResourceType.AGENT,
              requiredPermission: PermissionBits.VIEW,
            }))
          )
            throw new Error('PIPELINE_SELECTION_UNAVAILABLE');
          source = linked;
        }
        const instructions = 'instructions' in step ? step.instructions : '';
        return validate({
          ...source,
          id: index === 0 ? agent.id : `${agent.id}_step_${step.id}`,
          name: index === 0 ? agent.name : step.name,
          ...config.model,
          model_parameters: pipelineParameters(config.model.model),
          tools: [...config.tools],
          additional_instructions: [source.additional_instructions, instructions]
            .filter(Boolean)
            .join('\n'),
          pipelineId: undefined,
          agent_ids: [],
          edges: [],
          subagents: undefined,
        });
      }),
  );
  const [first, ...rest] = stages;
  if (!first) throw new Error('PIPELINE_MODEL_REQUIRED');
  return [first, ...rest];
}

export async function initializePipeline(
  params: InitializeAgentParams,
  db: InitializeAgentDbMethods,
  remaining: Agent[],
  configs: Map<string, InitializedAgent>,
  initialize: typeof initializeAgent,
): Promise<{ primary: InitializedAgent; edges: GraphEdge[] }> {
  const primary = await initialize(params, db);
  let previous = primary.id;
  const edges: GraphEdge[] = [];
  for (const agent of remaining) {
    params.signal?.throwIfAborted();
    const config = await initialize(
      {
        ...params,
        agent,
        isInitialAgent: false,
        accessibleSkillIds: [],
        skillAuthoringAvailable: false,
      },
      db,
    );
    configs.set(config.id, config);
    edges.push({ from: previous, to: config.id, edgeType: 'direct' });
    previous = config.id;
  }
  return { primary, edges };
}
