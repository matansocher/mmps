import { zodTextFormat } from 'openai/helpers/zod';
import type { Response as OpenAIResponse } from 'openai/resources/responses/responses';
import { z } from 'zod';
import { getErrorMessage, Logger } from '@core/utils';
import { CHAT_MODEL, CHAT_MODEL_REASONING_EFFORT } from '@services/openai/constants';
import { provideOpenAiClient } from '@services/openai/provide-openai-client';
import { recordUsage } from '@shared/ai/usage/record-usage';
import { computeModelCost } from '@shared/ai/utils/model-pricing';

const logger = new Logger('openai:get-response');

class MalformedOutputError extends Error {}

type GetResponseOptions<T extends z.ZodTypeAny> = {
  source: string; // the feature this call is for, as shown in the weekly usage report
  input: string;
  instructions: string;
  store?: boolean;
  previousResponseId?: string;
  model?: string;
  temperature?: number;
  schema: T;
};

type GetResponseRes<T> = {
  id: string;
  result: T;
};

function createRequestOptions<T extends z.ZodTypeAny>(options: GetResponseOptions<T>) {
  const { input, store = true, instructions, previousResponseId, model = CHAT_MODEL, temperature, schema } = options;
  return {
    model,
    reasoning: { effort: CHAT_MODEL_REASONING_EFFORT },
    ...(temperature !== undefined ? { temperature } : {}),
    store,
    instructions,
    input,
    ...(previousResponseId ? { previous_response_id: previousResponseId } : {}),
    text: { format: zodTextFormat(schema, 'something') },
  };
}

function getOutputTexts(response: OpenAIResponse): string[] {
  return response.output.flatMap((item) => (item.type === 'message' ? item.content : [])).flatMap((content) => (content.type === 'output_text' ? [content.text] : []));
}

function recordResponseUsage(source: string, { model, usage }: OpenAIResponse, durationMs: number): void {
  if (!usage) return;
  const tokensCached = usage.input_tokens_details?.cached_tokens ?? 0;
  recordUsage({
    source,
    durationMs,
    usage: {
      model,
      tokensIn: usage.input_tokens,
      tokensOut: usage.output_tokens,
      tokensTotal: usage.total_tokens,
      tokensCached,
      cost: computeModelCost(model, { inputTokens: usage.input_tokens, outputTokens: usage.output_tokens, cachedInputTokens: tokensCached }),
      llmCalls: 1,
      toolCalls: 0,
    },
  });
}

async function requestParsedResponse<T extends z.ZodTypeAny>(options: GetResponseOptions<T>): Promise<GetResponseRes<z.infer<T>>> {
  const startedAt = Date.now();
  const response = await provideOpenAiClient().responses.create(createRequestOptions<T>(options));
  // Recorded before parsing, since output that can't be used is billed too.
  recordResponseUsage(options.source, response, Date.now() - startedAt);
  // The model sometimes emits the JSON in several text parts, so only the first one is parsed; output_text would concatenate them all.
  const texts = getOutputTexts(response);
  if (response.status !== 'completed' || !texts.length) {
    throw new Error(`OpenAI returned no parsable output (status: ${response.status})`);
  }
  try {
    return { id: response.id, result: options.schema.parse(JSON.parse(texts[0])) };
  } catch (err) {
    const partLengths = texts.map((text) => text.length).join(', ');
    throw new MalformedOutputError(`OpenAI returned malformed output (text part lengths: ${partLengths}): ${getErrorMessage(err)}`, { cause: err });
  }
}

export async function getResponse<T extends z.ZodTypeAny>(options: GetResponseOptions<T>): Promise<GetResponseRes<z.infer<T>>> {
  try {
    return await requestParsedResponse(options);
  } catch (err) {
    if (!(err instanceof MalformedOutputError)) {
      throw err;
    }
    logger.warn(`${err.message}. Retrying once.`);
    return requestParsedResponse(options);
  }
}
