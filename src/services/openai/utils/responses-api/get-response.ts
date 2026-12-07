import { zodTextFormat } from 'openai/helpers/zod';
import { z } from 'zod';
import { CHAT_MODEL, CHAT_MODEL_REASONING_EFFORT } from '@services/openai/constants';
import { provideOpenAiClient } from '@services/openai/provide-openai-client';

type GetResponseOptions<T extends z.ZodTypeAny> = {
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

export async function getResponse<T extends z.ZodTypeAny>(options: GetResponseOptions<T>): Promise<GetResponseRes<z.infer<T>>> {
  const client = provideOpenAiClient();
  const response = await client.responses.parse(createRequestOptions<T>(options));
  // output_text concatenates every text part, so it breaks when the model emits the JSON more than once; output_parsed is the first parsed part.
  if (response.output_parsed == null) {
    throw new Error(`OpenAI returned no parsable output (status: ${response.status})`);
  }
  return { id: response.id, result: response.output_parsed as z.infer<T> };
}
