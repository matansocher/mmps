import type { Response as OpenAIResponse } from 'openai/resources/responses/responses';
import { recordUsage } from '@shared/ai/usage/record-usage';
import { computeModelCost, computeWebSearchCost } from '@shared/ai/utils/model-pricing';

export function recordResponseUsage(source: string, { model, usage, output }: OpenAIResponse, durationMs: number): void {
  if (!usage) return;
  const tokensCached = usage.input_tokens_details?.cached_tokens ?? 0;
  const cacheWriteTokens = usage.input_tokens_details?.cache_write_tokens ?? 0;
  // Only searches carry a fee; opening a result page or finding text in it doesn't.
  const webSearches = output.filter((item) => item.type === 'web_search_call' && item.action?.type === 'search').length;
  recordUsage({
    source,
    durationMs,
    usage: {
      model,
      tokensIn: usage.input_tokens,
      tokensOut: usage.output_tokens,
      tokensTotal: usage.total_tokens,
      tokensCached,
      cost: computeModelCost(model, { inputTokens: usage.input_tokens, outputTokens: usage.output_tokens, cachedInputTokens: tokensCached, cacheWriteTokens }) + computeWebSearchCost(webSearches),
      llmCalls: 1,
      toolCalls: webSearches,
    },
  });
}
