import type { OpenAI } from 'openai';
import { recordUsage } from '@shared/ai/usage/record-usage';
import { provideOpenAiClient } from '../provide-openai-client';
import { createTranscription } from './create-transcription';

vi.mock('../provide-openai-client', () => ({ provideOpenAiClient: vi.fn() }));
vi.mock('@shared/ai/usage/record-usage', () => ({ recordUsage: vi.fn() }));

const file = new File(['audio'], 'note.ogg');
const mockTranscription = (result: unknown) => vi.mocked(provideOpenAiClient).mockReturnValue({ audio: { transcriptions: { create: vi.fn().mockResolvedValue(result) } } } as unknown as OpenAI);

describe('createTranscription()', () => {
  beforeEach(() => vi.mocked(recordUsage).mockClear());

  test('should return the text and record the cost by audio length', async () => {
    mockTranscription({ text: 'שלום', usage: { type: 'duration', seconds: 120 } });
    expect(await createTranscription(file, 'test-feature')).toEqual('שלום');
    expect(recordUsage).toHaveBeenCalledExactlyOnceWith({
      source: 'test-feature',
      durationMs: expect.any(Number),
      usage: { model: 'gpt-transcribe', tokensIn: 0, tokensOut: 0, tokensTotal: 0, tokensCached: 0, cost: expect.closeTo(0.009, 9), llmCalls: 1, toolCalls: 0 },
    });
  });

  test('should still return the text when no duration is reported', async () => {
    mockTranscription({ text: 'שלום' });
    expect(await createTranscription(file, 'test-feature')).toEqual('שלום');
    expect(recordUsage).not.toHaveBeenCalled();
  });
});
