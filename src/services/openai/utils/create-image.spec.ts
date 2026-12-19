import type { OpenAI } from 'openai';
import { recordUsage } from '@shared/ai/usage/record-usage';
import { provideOpenAiClient } from '../provide-openai-client';
import { createImage } from './create-image';

vi.mock('../provide-openai-client', () => ({ provideOpenAiClient: vi.fn() }));
vi.mock('@shared/ai/usage/record-usage', () => ({ recordUsage: vi.fn() }));

const data = [{ b64_json: Buffer.from('png').toString('base64') }];
const usage = { input_tokens: 100, output_tokens: 1000, total_tokens: 1100 };
const mockImage = (result: unknown) => vi.mocked(provideOpenAiClient).mockReturnValue({ images: { generate: vi.fn().mockResolvedValue(result) } } as unknown as OpenAI);

describe('createImage()', () => {
  beforeEach(() => vi.mocked(recordUsage).mockClear());

  test('should return the image and record its usage and cost', async () => {
    mockImage({ data, usage });
    expect(await createImage('a hedgehog', 'test-feature')).toEqual(Buffer.from('png'));
    expect(recordUsage).toHaveBeenCalledExactlyOnceWith({
      source: 'test-feature',
      durationMs: expect.any(Number),
      usage: { model: 'gpt-image-2.5-flare', tokensIn: 100, tokensOut: 1000, tokensTotal: 1100, tokensCached: 0, cost: expect.closeTo(0.0305, 9), llmCalls: 1, toolCalls: 0 },
    });
  });

  test('should still return the image when no usage is reported', async () => {
    mockImage({ data });
    expect(await createImage('a hedgehog', 'test-feature')).toEqual(Buffer.from('png'));
    expect(recordUsage).not.toHaveBeenCalled();
  });
});
