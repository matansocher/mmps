import type { Uploadable } from 'openai';
import { Logger } from '@core/utils';
import { recordUsage } from '@shared/ai/usage/record-usage';
import { computeTranscriptionCost } from '@shared/ai/utils/model-pricing';
import { TRANSCRIPTION_MODEL } from '../constants';
import { provideOpenAiClient } from '../provide-openai-client';

const logger = new Logger('openai:create-transcription');

// source: the feature this call is for, as shown in the weekly usage report
export async function createTranscription(file: Uploadable, source: string): Promise<string> {
  const startedAt = Date.now();
  const { text, usage } = await provideOpenAiClient().audio.transcriptions.create({ file, model: TRANSCRIPTION_MODEL });
  if (usage?.type === 'duration') {
    const cost = computeTranscriptionCost(TRANSCRIPTION_MODEL, usage.seconds);
    recordUsage({ source, durationMs: Date.now() - startedAt, usage: { model: TRANSCRIPTION_MODEL, tokensIn: 0, tokensOut: 0, tokensTotal: 0, tokensCached: 0, cost, llmCalls: 1, toolCalls: 0 } });
  } else {
    logger.warn(`No audio duration returned for a transcription (source=${source}); its usage was not recorded`);
  }
  return text;
}
