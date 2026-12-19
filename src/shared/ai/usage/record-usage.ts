import { getErrorMessage, Logger } from '@core/utils';
import type { UsageCallbackHandler, UsageSummary } from '../utils';
import { saveUsageRecord } from './usage.repository';

const logger = new Logger('ai:usage');

type UsageContext = {
  readonly source: string;
  readonly chatId?: number;
  readonly durationMs: number;
};

export type RecordUsageParams = UsageContext & { readonly handler: UsageCallbackHandler };

// For LangChain call sites (chatbot, chilli, secretary, ...), which collect usage in a callback handler.
export function recordModelUsage({ handler, ...context }: RecordUsageParams): void {
  const usage = handler.summary();
  if (usage.llmCalls > 0) recordUsage({ ...context, usage });
}

// Logs a structured usage line and fire-and-forget persists the usage, so all AI spend lands in one store.
export function recordUsage({ source, chatId, usage, durationMs }: UsageContext & { readonly usage: UsageSummary }): void {
  logger.log(
    `💰 usage source=${source}${chatId !== undefined ? ` chatId=${chatId}` : ''} model=${usage.model} in=${usage.tokensIn} (cached=${usage.tokensCached}) out=${usage.tokensOut} total=${usage.tokensTotal} cost=$${usage.cost.toFixed(6)} llmCalls=${usage.llmCalls} toolCalls=${usage.toolCalls} duration=${durationMs}ms`,
  );

  saveUsageRecord({
    source,
    ...(chatId !== undefined ? { chatId } : {}),
    model: usage.model,
    tokensIn: usage.tokensIn,
    tokensOut: usage.tokensOut,
    tokensTotal: usage.tokensTotal,
    tokensCached: usage.tokensCached,
    cost: usage.cost,
    durationMs,
    llmCalls: usage.llmCalls,
    toolCalls: usage.toolCalls,
  }).catch((err) => logger.error(`Failed to persist usage record (source=${source}): ${getErrorMessage(err)}`));
}
