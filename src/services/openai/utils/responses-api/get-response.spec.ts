import { maybeParseResponse } from 'openai/lib/ResponsesParser';
import { z } from 'zod';
import { provideOpenAiClient } from '@services/openai/provide-openai-client';
import { getResponse } from './get-response';

vi.mock('@services/openai/provide-openai-client', () => ({ provideOpenAiClient: vi.fn() }));

const schema = z.object({ isEvent: z.boolean() });

function mockRawResponse(status: string, texts: ReadonlyArray<string>) {
  const raw = { id: 'resp_1', status, output: [{ type: 'message', content: texts.map((text) => ({ type: 'output_text', text })) }] };
  vi.mocked(provideOpenAiClient).mockReturnValue({ responses: { parse: async (params: Parameters<typeof maybeParseResponse>[1]) => maybeParseResponse(raw as any, params) } } as any);
}

describe('getResponse()', () => {
  test('should return the first parsed output when the model emits the JSON twice', async () => {
    mockRawResponse('completed', ['{"isEvent":false}\n', '{"isEvent":false}']);
    expect(await getResponse({ input: 'x', instructions: 'y', schema })).toEqual({ id: 'resp_1', result: { isEvent: false } });
  });

  test('should throw when there is no parsable output', async () => {
    mockRawResponse('incomplete', ['{"isEv']);
    await expect(getResponse({ input: 'x', instructions: 'y', schema })).rejects.toThrow('OpenAI returned no parsable output (status: incomplete)');
  });
});
