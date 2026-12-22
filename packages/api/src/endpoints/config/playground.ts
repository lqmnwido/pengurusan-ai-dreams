import { z } from 'zod';
import {
  playgroundConfigSchema,
  playgroundRequest,
  normalizeEndpointName,
  replaceSpecialVars,
  hasActivePiiPatterns,
} from 'librechat-data-provider';
import type { AgentInstructionsPrompt } from 'librechat-data-provider';
import type { RequestHandler, Response } from 'express';
import type { ResolveLinkedInstructions } from '~/agents/instructions/linked';
import type { RequestModelsConfigResult } from './service';
import type { ServerRequest } from '~/types';
import { resolveServedCustomEndpoints } from '~/endpoints/custom/config';
import { configuredModelServer } from '~/admin/connection';
import { readMetadata } from '~/admin/detection';
import { isEnabled } from '~/utils/common';

const completion = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })),
  usage: z.object({ total_tokens: z.number().nonnegative().optional() }).nullish(),
});

export function playgroundLimiters(
  env: NodeJS.ProcessEnv,
  ip: RequestHandler,
  user: RequestHandler,
): RequestHandler[] {
  return [
    ...(isEnabled(env.LIMIT_MESSAGE_IP) ? [ip] : []),
    ...(isEnabled(env.LIMIT_MESSAGE_USER) ? [user] : []),
  ];
}

type TestAgent = {
  id: string;
  tenantId?: string | null;
  provider: string;
  model: string;
  name?: string | null;
  instructions?: string | null;
  instructionsPrompt?: AgentInstructionsPrompt | null;
  additional_instructions?: string | null;
  model_parameters?: object | null;
  sdk_runtime?: object | null;
};

const sampling = z.object({
  temperature: z.number().min(0).max(2).nullish(),
  top_p: z.number().min(0).max(1).nullish(),
  max_tokens: z.number().int().positive().nullish(),
  frequency_penalty: z.number().nullish(),
  presence_penalty: z.number().nullish(),
  stop: z.array(z.string()).nullish(),
});
const agentInput = playgroundRequest.pick({ prompt: true });
const agentParams = z.object({ id: z.string().min(1) });

type Dependencies = {
  agents?: {
    getAgent: (filter: { id: string; tenantId: string | null }) => Promise<TestAgent | null>;
    resolveLinkedInstructions: ResolveLinkedInstructions;
  };
  moderation?: string;
  checkBalance?: string;
  getRequestModelsConfig: (
    req: ServerRequest,
    endpoint: string,
  ) => Promise<RequestModelsConfigResult>;
  fetchImpl: (url: string, options: RequestInit) => Promise<globalThis.Response>;
};

/** A single inference with no chat, message, trace, file or transaction persistence. */
export function createPlaygroundHandler({
  getRequestModelsConfig,
  fetchImpl,
  moderation,
  checkBalance,
  agents,
}: Dependencies) {
  return async (
    req: ServerRequest & { resourceAccess?: { resourceInfo?: TestAgent } },
    res: Response,
  ): Promise<Response | undefined> => {
    res.setHeader('Cache-Control', 'no-store');
    const config = req.config;
    if (!req.user || !config) return res.sendStatus(403);
    let prompt: string;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    res.once('close', cancel);
    try {
      const settings = playgroundConfigSchema.parse(config.config?.endpoints?.playground ?? {});
      let endpoint: string;
      let model: string;
      let agent: TestAgent | undefined;
      if (agents) {
        const input = agentInput.safeParse(req.body);
        if (!input.success) return res.sendStatus(400);
        prompt = input.data.prompt;
        const params = agentParams.safeParse(req.params);
        if (!params.success) return res.sendStatus(400);
        const tenantId = req.user.tenantId ?? null;
        const { id } = params.data;
        // The resource gate loads the agent unless a role capability grants access directly.
        const saved = req.resourceAccess?.resourceInfo ?? (await agents.getAgent({ id, tenantId }));
        if (
          !saved ||
          saved.id !== id ||
          (saved.tenantId ?? null) !== tenantId ||
          saved.sdk_runtime ||
          !saved.provider ||
          !saved.model ||
          hasActivePiiPatterns(config.filters?.agentInstructions?.pii) ||
          hasActivePiiPatterns(config.filters?.modelParameters?.pii)
        )
          return res.sendStatus(403);
        endpoint = normalizeEndpointName(saved.provider);
        model = saved.model;
        const allowed = config.endpoints?.agents?.allowedProviders;
        if (allowed?.length && !allowed.includes(endpoint)) return res.sendStatus(403);
        agent = saved;
      } else {
        const input = playgroundRequest.safeParse(req.body);
        if (!input.success) return res.sendStatus(400);
        ({ endpoint, model, prompt } = input.data);
      }
      const provider = resolveServedCustomEndpoints(config.endpoints?.custom ?? []).get(endpoint);
      if (
        !settings.enabled ||
        !provider ||
        (provider.tenantId && provider.tenantId !== req.user.tenantId) ||
        config.modelSpecs?.enforce ||
        (config.balance?.enabled ?? isEnabled(checkBalance)) ||
        isEnabled(moderation) ||
        config.messageFilter?.pii ||
        config.filters?.messages?.pii ||
        provider.models?.disabled?.includes(model)
      ) {
        return res.sendStatus(403);
      }
      const server = configuredModelServer(provider, req, config);
      if (!server.ok || server.userProvided) return res.sendStatus(403);
      const catalog = await getRequestModelsConfig(req, endpoint);
      if (!catalog.ok || !catalog.modelsConfig[endpoint]?.includes(model))
        return res.sendStatus(403);
      const start = performance.now();
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(settings.timeoutMs)]);
      signal.throwIfAborted();
      let instructions = agent?.instructions;
      if (agent?.instructionsPrompt && agents) {
        const linked = await agents.resolveLinkedInstructions({
          link: agent.instructionsPrompt,
          signal,
          filters: config.filters,
          config: config.endpoints?.agents?.linkedInstructions,
        });
        if (linked.status !== 'resolved') return res.sendStatus(403);
        instructions = linked.prompt;
      }
      const system = [instructions, agent?.additional_instructions].filter(Boolean).join('\n\n');
      const messages = [];
      if (system) messages.push({ role: 'system', content: replaceSpecialVars({ text: system }) });
      messages.push({ role: 'user', content: prompt });
      const params = sampling.parse(agent?.model_parameters ?? {});
      const response = await fetchImpl(`${server.apiURL}/chat/completions`, {
        method: 'POST',
        headers: { ...server.headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages,
          ...Object.fromEntries(Object.entries(params).filter(([, value]) => value != null)),
          stream: false,
          store: false,
        }),
        redirect: 'error',
        signal,
      });
      const result = completion.parse(await readMetadata(response, settings.maxResponseBytes));
      const output = result.choices[0]?.message.content;
      if (!output?.trim()) return res.sendStatus(502);
      return res.json({
        output,
        configuration: {
          endpoint,
          model,
          parameters: params,
          ...(agent ? { agentId: agent.id, ...(agent.name ? { agentName: agent.name } : {}) } : {}),
        },
        elapsedMs: Math.round(performance.now() - start),
        tokens: result.usage?.total_tokens,
      });
    } catch {
      if (!controller.signal.aborted) return res.sendStatus(502);
    } finally {
      res.off('close', cancel);
    }
  };
}
