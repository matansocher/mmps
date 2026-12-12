import { chunk } from '@core/utils';
import { CHAT_MODEL, CHAT_MODEL_REASONING_EFFORT } from '../constants';
import { provideOpenAiClient } from '../provide-openai-client';

export async function getChatCompletion(prompt: string, userText: string = ''): Promise<string | null> {
  const client = provideOpenAiClient();
  let userMessages;
  if (typeof userText === 'string') {
    userMessages = [userText].filter(Boolean);
  } else {
    // array
    userMessages = chunk(userText, 100);
  }
  const result = await client.chat.completions.create({
    messages: [
      {
        role: 'system',
        content: prompt,
      },
      ...userMessages.map((message) => ({
        role: 'user' as const,
        content: typeof message === 'string' ? message : JSON.stringify(message),
      })),
    ],
    model: CHAT_MODEL,
    reasoning_effort: CHAT_MODEL_REASONING_EFFORT,
  });
  return result.choices[0].message.content;
}
