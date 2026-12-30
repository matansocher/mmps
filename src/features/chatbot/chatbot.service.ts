import { AIMessage } from '@langchain/core/messages';
import { BaseCheckpointSaver } from '@langchain/langgraph-checkpoint';
import { ChatOpenAI } from '@langchain/openai';
import { format } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';
import { modelCallLimitMiddleware, toolCallLimitMiddleware } from 'langchain';
import { env } from 'node:process';
import { z } from 'zod';
import { DEFAULT_TIMEZONE } from '@core/config/main.config';
import { getErrorMessage, Logger } from '@core/utils';
import { CHAT_MODEL, CHAT_MODEL_REASONING_EFFORT } from '@services/openai/constants';
import { recordModelUsage, ToolCallbackOptions, UsageCallbackHandler } from '@shared/ai';
import { agent } from './agent';
import {
  AiService,
  createAgentService,
  createConfirmActionMiddleware,
  createDanglingToolCallsMiddleware,
  createGuardrailNotifier,
  createMemoryContextMiddleware,
  createPiiGuardMiddleware,
  createSafeSummarizationMiddleware,
  createStructuredResponseMiddleware,
  createToolRetryMiddleware,
  createUntrustedContentMiddleware,
  describeMissingStructuredResponse,
  PROACTIVE_MESSAGE_KWARGS,
  ThreadGate,
  UNTRUSTED_PROACTIVE_MESSAGE_KWARGS,
} from './agent';
import { CHATBOT_CONFIG, CHATBOT_SUMMARIZATION_TRIGGER, CHATBOT_SUMMARY_PROMPT } from './chatbot.config';
import { getFailureReason } from './reply-actions/failure';
import { ChatbotResponse, ProcessMessageOptions, StructuredChatbotResponse } from './types';
import { buildProactiveMessageContent, formatAgentResponse, getThreadId } from './utils';

function isProcessMessageOptions(value: unknown): value is ProcessMessageOptions {
  return typeof value === 'object' && value !== null && !('_def' in value);
}

export class ChatbotService {
  private readonly logger = new Logger('chatbot:service');
  private readonly model: ChatOpenAI;
  private readonly summaryModel: ChatOpenAI;
  private readonly aiService: AiService;
  private readonly threadGate = new ThreadGate();

  constructor(checkpointer?: BaseCheckpointSaver, sendGuardrailAlert?: (text: string) => Promise<unknown>) {
    this.model = new ChatOpenAI({ model: CHAT_MODEL, reasoning: { effort: CHAT_MODEL_REASONING_EFFORT }, temperature: 0.2, apiKey: env.OPENAI_API_KEY, timeout: 120_000 });
    // Summarization is plain compression, so it runs without a custom temperature.
    // Never streamed, so a summary can't show up in the chat as if it were the reply.
    this.summaryModel = new ChatOpenAI({ model: CHAT_MODEL, reasoning: { effort: CHAT_MODEL_REASONING_EFFORT }, apiKey: env.OPENAI_API_KEY, timeout: 120_000, disableStreaming: true });

    const toolCallbackOptions: ToolCallbackOptions = {
      enableLogging: false,
      // onToolStart: async (toolName, input) => {
      //   this.logger.log(`🔧 Tool Start: ${toolName}, Parameters: ${JSON.stringify(input)}`);
      // },
      // onToolEnd: async (toolName, output, metadata) => {
      //   this.logger.log(`✅ Tool End: ${toolName} (${metadata?.duration}ms)`);
      // },
      onToolError: async (toolName, error, metadata) => {
        this.logger.error(`❌ Tool Error: ${toolName} (${metadata?.duration}ms), Error: ${error.message}`);
      },
    };

    // Compresses older turns into a running summary once the thread grows past the trigger,
    // keeping recent messages verbatim. Replaces the old drop-oldest truncation, and the
    // summarized state is persisted by the checkpointer (item #1) instead of being deleted.
    //
    // Bounded by tokens, not message counts: a single retained message can carry a base64 image
    // or a full transcript, so a message-only limit doesn't bound the context window or the size
    // of the MongoDB checkpoint document (16 MiB limit). The trigger array is OR'd — summarize
    // when the history exceeds the token budget OR the message-count fallback (which also needs
    // a token floor so it can't re-fire every turn) — and `keep` is token-based so the retained
    // tail fits a real budget.
    //
    // Wrapped in a safe guard: if the underlying summarizer fails, the original history is
    // preserved rather than replaced with an error-shaped summary.
    const summarization = createSafeSummarizationMiddleware({
      model: this.summaryModel,
      trigger: CHATBOT_SUMMARIZATION_TRIGGER,
      keep: { tokens: CHATBOT_CONFIG.summarization.keepTokens },
      summaryPrompt: CHATBOT_SUMMARY_PROMPT,
    });

    // Bounded turn: cap model requests and tool calls per run so a request timeout (which only
    // covers one model call) and recursionLimit (which only bounds graph steps) are not the sole
    // ceilings. Model limit ends the run gracefully; tool limit blocks further tool calls but lets
    // the model still produce an answer.
    // A model-limit exit skips afterAgent, so reset checkpointed counters before each turn.
    const modelCallLimit = {
      ...modelCallLimitMiddleware({ runLimit: CHATBOT_CONFIG.execution.modelCallLimitPerRun, exitBehavior: 'end' }),
      beforeAgent: () => ({ runModelCallCount: 0 }),
    };
    const toolCallLimit = {
      ...toolCallLimitMiddleware({ runLimit: CHATBOT_CONFIG.execution.toolCallLimitPerRun, exitBehavior: 'continue' }),
      beforeAgent: () => ({ runToolCallCount: {} }),
    };

    // Retries read-only tool calls (weather, search, list actions, ...) on timeouts, 429 and 5xx,
    // and returns clear errors the model can act on. Calls with side effects are never retried.
    const toolRetry = createToolRetryMiddleware();

    // Patches tool calls left without a result (e.g. a turn cut off by a restart) so the thread keeps working.
    const danglingToolCalls = createDanglingToolCallsMiddleware();

    // Injects stored long-term memory facts into the system prompt so they survive summarization and the checkpoint TTL.
    const memoryContext = createMemoryContextMiddleware({ maxFacts: CHATBOT_CONFIG.memory.maxInjectedFacts, maxChars: CHATBOT_CONFIG.memory.maxInjectedChars });

    // Guardrails: redact credit cards in user input and credentials in tool results, wrap third-party
    // tool output as untrusted data, and block side-effecting calls in a turn that read untrusted
    // content until the user confirms. Each trigger sends a Telegram alert when a sender is given.
    const notify = sendGuardrailAlert ? createGuardrailNotifier(sendGuardrailAlert) : undefined;
    const piiGuard = createPiiGuardMiddleware({ notify });
    const untrustedContent = createUntrustedContentMiddleware({ notify });

    this.aiService = createAgentService(agent(), {
      model: this.model,
      checkpointer,
      middleware: [
        summarization,
        memoryContext,
        modelCallLimit,
        toolCallLimit,
        piiGuard,
        createConfirmActionMiddleware(),
        untrustedContent,
        toolRetry,
        danglingToolCalls,
        createStructuredResponseMiddleware(),
      ],
      toolCallbackOptions,
    });
  }

  async processMessage(message: string, chatId: number, options?: ProcessMessageOptions): Promise<ChatbotResponse>;
  async processMessage<T extends z.ZodTypeAny>(message: string, chatId: number, responseSchema: T, options?: ProcessMessageOptions): Promise<StructuredChatbotResponse<T>>;
  async processMessage<T extends z.ZodTypeAny>(
    message: string,
    chatId: number,
    responseSchemaOrOptions?: T | ProcessMessageOptions,
    maybeOptions?: ProcessMessageOptions,
  ): Promise<ChatbotResponse | StructuredChatbotResponse<T>> {
    const responseSchema = isProcessMessageOptions(responseSchemaOrOptions) ? undefined : responseSchemaOrOptions;
    const options = isProcessMessageOptions(responseSchemaOrOptions) ? responseSchemaOrOptions : maybeOptions;
    try {
      const formattedTime = format(toZonedTime(new Date(), DEFAULT_TIMEZONE), "yyyy-MM-dd'T'HH:mm:ss");
      const contextualMessage = `[Context: User ID: ${chatId}, Time: ${formattedTime} (${DEFAULT_TIMEZONE})]\n\n${message}`;
      const threadId = getThreadId(chatId);

      const usageHandler = CHATBOT_CONFIG.usageTracking ? new UsageCallbackHandler() : undefined;
      const startedAt = Date.now();
      // Recorded in `finally` so the turn's usage is captured even if a later step throws.
      try {
        const result = await this.threadGate.runTurn(threadId, () =>
          this.aiService.invoke(contextualMessage, {
            threadId,
            images: options?.images,
            // Single wall-clock deadline for the whole turn, regardless of how many model/tool calls it makes.
            signal: AbortSignal.timeout(CHATBOT_CONFIG.execution.turnTimeoutMs),
            invocationSource: 'chatbot',
            callbacks: [...(usageHandler ? [usageHandler] : []), ...(options?.callbacks ?? [])],
            responseSchema,
          }),
        );

        const agentResponse = formatAgentResponse(result);

        if (!responseSchema) {
          return agentResponse;
        }

        // Produced by the agent's own final step (see createStructuredResponseMiddleware). Missing
        // when the run ended early, e.g. on the model-call limit.
        const { structuredResponse } = result as typeof result & { readonly structuredResponse?: unknown };
        if (structuredResponse === undefined) {
          const details = describeMissingStructuredResponse(result.messages.at(-1));
          throw new Error(`Agent did not produce a structured response (${details} durationMs=${Date.now() - startedAt})`);
        }
        return { response: agentResponse, structured: structuredResponse as z.infer<T> };
      } finally {
        if (usageHandler) {
          recordModelUsage({ source: options?.source ?? 'chatbot', chatId, handler: usageHandler, durationMs: Date.now() - startedAt });
        }
      }
    } catch (err) {
      this.logger.error(`Error processing message for user ${chatId}: ${getErrorMessage(err)}`);
      if (responseSchema) {
        throw err;
      }
      return {
        message: 'Sorry, I encountered an error processing your request. Please try again.',
        toolResults: [],
        timestamp: new Date().toISOString(),
        failure: getFailureReason(err),
      };
    }
  }

  // Best effort: a scheduler's send must never fail because recording it in memory did.
  async recordProactiveMessage(chatId: number, text: string, source: string, { untrusted = false }: { readonly untrusted?: boolean } = {}): Promise<void> {
    if (!text?.trim()) {
      return;
    }
    try {
      const content = buildProactiveMessageContent(text, source, CHATBOT_CONFIG.proactiveMemory.maxChars, undefined, untrusted);
      const message = new AIMessage({ content, additional_kwargs: untrusted ? UNTRUSTED_PROACTIVE_MESSAGE_KWARGS : PROACTIVE_MESSAGE_KWARGS });
      const threadId = getThreadId(chatId);
      await this.threadGate.runAppend(threadId, () => this.aiService.appendMessages([message], { threadId, invocationSource: `chatbot-proactive-${source}` }));
    } catch (err) {
      this.logger.warn(`Failed to record ${source} message in memory for chat ${chatId}: ${getErrorMessage(err)}`);
    }
  }
}
