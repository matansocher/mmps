import { wrapOpenAI } from 'langsmith/wrappers';
import { env } from 'node:process';
import { OpenAI } from 'openai';

let client: OpenAI;

export function provideOpenAiClient(): OpenAI {
  if (!client) {
    const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY, timeout: 120_000, maxRetries: 2 });
    client = env.LANGSMITH_TRACING === 'true' ? wrapOpenAI(openai) : openai;
  }
  return client;
}
