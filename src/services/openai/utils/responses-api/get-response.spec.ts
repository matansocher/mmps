import type { OpenAI } from 'openai';
import { z } from 'zod';
import { provideOpenAiClient } from '@services/openai/provide-openai-client';
import { recordUsage } from '@shared/ai/usage/record-usage';
import { getResponse } from './get-response';

vi.mock('@services/openai/provide-openai-client', () => ({ provideOpenAiClient: vi.fn() }));
vi.mock('@shared/ai/usage/record-usage', () => ({ recordUsage: vi.fn() }));

const schema = z.object({ isEvent: z.boolean() });
const options = { source: 'test-feature', input: 'x', instructions: 'y', schema };
const VALID = '{"isEvent":false}';
const DUPLICATED = `${VALID}${VALID}`;

function rawResponse(id: string, texts: ReadonlyArray<string>, status = 'completed') {
  return {
    id,
    status,
    model: 'gpt-6-luna',
    usage: { input_tokens: 1000, input_tokens_details: { cached_tokens: 400 }, output_tokens: 200, total_tokens: 1200 },
    output: [{ type: 'message', content: texts.map((text) => ({ type: 'output_text', text })) }],
  };
}

function mockResponses(...responses: ReadonlyArray<ReturnType<typeof rawResponse>>) {
  const create = vi.fn();
  responses.forEach((response) => create.mockResolvedValueOnce(response));
  vi.mocked(provideOpenAiClient).mockReturnValue({ responses: { create } } as unknown as OpenAI);
  return create;
}

describe('getResponse()', () => {
  beforeEach(() => vi.mocked(recordUsage).mockClear());

  test('should return the first parsed output when the model emits the JSON in two parts', async () => {
    const create = mockResponses(rawResponse('resp_1', [`${VALID}\n`, VALID]));
    expect(await getResponse(options)).toEqual({ id: 'resp_1', result: { isEvent: false } });
    expect(create).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['the JSON is duplicated in one part', DUPLICATED],
    ['the output does not match the schema', '{"isEvent":"no"}'],
  ])('should retry once when %s', async (_, text) => {
    const create = mockResponses(rawResponse('resp_1', [text]), rawResponse('resp_2', [VALID]));
    expect(await getResponse(options)).toEqual({ id: 'resp_2', result: { isEvent: false } });
    expect(create).toHaveBeenCalledTimes(2);
  });

  test('should throw with the output lengths when the retry is malformed too', async () => {
    const create = mockResponses(rawResponse('resp_1', [DUPLICATED]), rawResponse('resp_2', [DUPLICATED]));
    await expect(getResponse(options)).rejects.toThrow('OpenAI returned malformed output (text part lengths: 34): Unexpected non-whitespace character after JSON at position 17');
    expect(create).toHaveBeenCalledTimes(2);
  });

  test('should throw without retrying when the response is incomplete', async () => {
    const create = mockResponses(rawResponse('resp_1', ['{"isEv'], 'incomplete'));
    await expect(getResponse(options)).rejects.toThrow('OpenAI returned no parsable output (status: incomplete)');
    expect(create).toHaveBeenCalledTimes(1);
  });

  test('should not retry request failures', async () => {
    const create = vi.fn().mockRejectedValue(new Error('request failed'));
    vi.mocked(provideOpenAiClient).mockReturnValue({ responses: { create } } as unknown as OpenAI);
    await expect(getResponse(options)).rejects.toThrow('request failed');
    expect(create).toHaveBeenCalledTimes(1);
  });

  test('should record the usage and cost of the call under its source', async () => {
    mockResponses(rawResponse('resp_1', [VALID]));
    await getResponse(options);
    expect(recordUsage).toHaveBeenCalledExactlyOnceWith({
      source: 'test-feature',
      durationMs: expect.any(Number),
      usage: { model: 'gpt-6-luna', tokensIn: 1000, tokensOut: 200, tokensTotal: 1200, tokensCached: 400, cost: expect.closeTo(0.000164, 9), llmCalls: 1, toolCalls: 0 },
    });
  });

  test('should record both calls when the first output is malformed', async () => {
    mockResponses(rawResponse('resp_1', [DUPLICATED]), rawResponse('resp_2', [VALID]));
    await getResponse(options);
    expect(recordUsage).toHaveBeenCalledTimes(2);
  });

  test('should record the usage of an incomplete response', async () => {
    mockResponses(rawResponse('resp_1', ['{"isEv'], 'incomplete'));
    await expect(getResponse(options)).rejects.toThrow();
    expect(recordUsage).toHaveBeenCalledTimes(1);
  });
});
