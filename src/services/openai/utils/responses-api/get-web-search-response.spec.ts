import type { OpenAI } from 'openai';
import { provideOpenAiClient } from '@services/openai/provide-openai-client';
import { recordUsage } from '@shared/ai/usage/record-usage';
import { getWebSearchResponse } from './get-web-search-response';

vi.mock('@services/openai/provide-openai-client', () => ({ provideOpenAiClient: vi.fn() }));
vi.mock('@shared/ai/usage/record-usage', () => ({ recordUsage: vi.fn() }));

describe('getWebSearchResponse()', () => {
  test('should record the tokens plus a fee for each search, but not for opened pages', async () => {
    const response = {
      model: 'gpt-6-luna',
      output_text: 'answer',
      usage: { input_tokens: 1000, input_tokens_details: { cached_tokens: 400 }, output_tokens: 200, total_tokens: 1200 },
      output: [
        { type: 'web_search_call', action: { type: 'search' } },
        { type: 'web_search_call', action: { type: 'open_page' } },
        { type: 'web_search_call', action: { type: 'search' } },
        { type: 'message', content: [{ type: 'output_text', text: 'answer', annotations: [] }] },
      ],
    };
    vi.mocked(provideOpenAiClient).mockReturnValue({ responses: { create: vi.fn().mockResolvedValue(response) } } as unknown as OpenAI);

    expect(await getWebSearchResponse({ source: 'test-feature', input: 'news' })).toEqual({ text: 'answer', citations: [] });
    expect(recordUsage).toHaveBeenCalledExactlyOnceWith({
      source: 'test-feature',
      durationMs: expect.any(Number),
      usage: { model: 'gpt-6-luna', tokensIn: 1000, tokensOut: 200, tokensTotal: 1200, tokensCached: 400, cost: expect.closeTo(0.020164, 9), llmCalls: 1, toolCalls: 2 },
    });
  });
});
