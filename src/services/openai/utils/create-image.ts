import { IMAGE_GENERATION_MODEL } from '../constants';
import { provideOpenAiClient } from '../provide-openai-client';

// GPT Image models return base64 only (no hosted URL).
export async function createImage(prompt: string): Promise<Buffer> {
  const client = provideOpenAiClient();
  const response = await client.images.generate({
    model: IMAGE_GENERATION_MODEL,
    prompt,
    n: 1,
    size: '1024x1024',
  });
  const image = response.data?.[0]?.b64_json;
  if (!image) throw new Error('OpenAI returned no image data');
  return Buffer.from(image, 'base64');
}
