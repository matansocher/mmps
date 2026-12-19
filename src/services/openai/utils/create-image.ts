import { Logger } from '@core/utils';
import { recordUsage } from '@shared/ai/usage/record-usage';
import { computeImageCost } from '@shared/ai/utils/model-pricing';
import { IMAGE_GENERATION_MODEL } from '../constants';
import { provideOpenAiClient } from '../provide-openai-client';

const logger = new Logger('openai:create-image');

// GPT Image models return base64 only (no hosted URL).
// source: the feature this call is for, as shown in the weekly usage report
export async function createImage(prompt: string, source: string): Promise<Buffer> {
  const client = provideOpenAiClient();
  const startedAt = Date.now();
  const response = await client.images.generate({
    model: IMAGE_GENERATION_MODEL,
    prompt,
    n: 1,
    size: '1024x1024',
  });
  const { usage } = response;
  if (usage) {
    const { input_tokens: tokensIn, output_tokens: tokensOut, total_tokens: tokensTotal } = usage;
    const cost = computeImageCost(IMAGE_GENERATION_MODEL, { inputTokens: tokensIn, outputTokens: tokensOut });
    recordUsage({ source, durationMs: Date.now() - startedAt, usage: { model: IMAGE_GENERATION_MODEL, tokensIn, tokensOut, tokensTotal, tokensCached: 0, cost, llmCalls: 1, toolCalls: 0 } });
  } else {
    logger.warn(`No token usage returned for an image (source=${source}); its usage was not recorded`);
  }
  const image = response.data?.[0]?.b64_json;
  if (!image) throw new Error('OpenAI returned no image data');
  return Buffer.from(image, 'base64');
}
