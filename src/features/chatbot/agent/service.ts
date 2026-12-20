import { BaseMessage, HumanMessage, SystemMessage } from '@langchain/core/messages';
import { RunnableConfig } from '@langchain/core/runnables';
import { randomUUID } from 'node:crypto';
import { env } from 'node:process';
import { isProd } from '@core/config';
import { AiServiceOptions, InvokeOptions } from '../types';
import { ChatbotAgent } from './factory';
import type { StructuredResponseContext } from './structured-response';

const AGENT_VERSION = env.npm_package_version || '1.0.0';

type AgentInput = Parameters<ChatbotAgent['invoke']>[0];

function createMessage(message: string, opts: Partial<InvokeOptions> = {}): AgentInput {
  const messages: BaseMessage[] = [];
  if (opts.system) {
    messages.push(new SystemMessage(opts.system));
  }
  if (opts.images?.length) {
    messages.push(
      new HumanMessage({
        content: [{ type: 'text', text: message }, ...opts.images.map((url) => ({ type: 'image_url', image_url: { url } }))],
      }),
    );
  } else {
    messages.push(new HumanMessage(message));
  }
  return { messages };
}

export class AiService {
  readonly name: string;
  readonly recursionLimit: number;
  readonly defaultCallbacks?: any[];

  constructor(
    readonly agent: ChatbotAgent,
    options: AiServiceOptions,
  ) {
    this.name = options.name;
    this.recursionLimit = options.recursionLimit ?? 100;
    this.defaultCallbacks = options.callbacks;
  }

  private createOptions(opts: Partial<InvokeOptions> = {}): RunnableConfig {
    const config: RunnableConfig = {
      recursionLimit: opts.recursionLimit ?? this.recursionLimit,
    };

    if (opts.signal) {
      config.signal = opts.signal;
    }

    if (opts.threadId) {
      config.configurable = { thread_id: opts.threadId, ...(opts.messageId ? { message_id: opts.messageId } : {}) };
    }

    // Invocation metadata so the full agent lifecycle is traceable and correlatable, not just
    // aggregate usage totals. Only safe correlation identifiers are attached here — never raw
    // prompts, emails, image payloads, or credentials.
    const runId = opts.runId ?? randomUUID();
    config.runId = runId;
    config.runName = opts.runName ?? `${this.name.toLowerCase()}.turn`;

    const invocationSource = opts.invocationSource ?? this.name.toLowerCase();
    config.tags = [...new Set([this.name.toLowerCase(), invocationSource, isProd ? 'prod' : 'dev', ...(opts.tags ?? [])])];
    config.metadata = {
      runId,
      invocationSource,
      agentName: this.name,
      agentVersion: AGENT_VERSION,
      ...(opts.threadId ? { threadId: opts.threadId } : {}),
      ...(opts.requestId ? { requestId: opts.requestId } : {}),
      ...(opts.metadata ?? {}),
    };

    // Merge default callbacks with runtime callbacks
    const callbacks = [...(this.defaultCallbacks || []), ...(opts.callbacks || [])];
    if (callbacks.length > 0) {
      config.callbacks = callbacks;
    }

    return config;
  }

  // Context bounding is now handled inside the agent graph by `summarizationMiddleware`
  // (item #4), which compresses old turns into a summary and persists via the checkpointer.
  async invoke(message: string, opts: Partial<InvokeOptions> = {}) {
    const context: StructuredResponseContext = { responseSchema: opts.responseSchema };
    return this.agent.invoke(createMessage(message, opts), { ...this.createOptions(opts), context } as RunnableConfig);
  }

  stream(message: string, opts: Partial<InvokeOptions> = {}) {
    return this.agent.stream(createMessage(message, opts), this.createOptions(opts));
  }

  // Appends messages to a thread without running the agent. Without `asNode`, LangGraph attributes
  // the write to the last node that ran, so a finished thread stays finished (no pending tasks).
  async appendMessages(messages: BaseMessage[], opts: Partial<InvokeOptions> = {}) {
    if (!opts.threadId) {
      throw new Error('threadId is required to append messages');
    }
    return this.agent.graph.updateState(this.createOptions(opts), { messages });
  }

  async getState(opts: Partial<InvokeOptions> = {}) {
    return this.agent.graph.getState(this.createOptions(opts));
  }
}
