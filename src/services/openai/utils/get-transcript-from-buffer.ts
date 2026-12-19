import { toFile } from 'openai';
import { createTranscription } from './create-transcription';

export async function getTranscriptFromBuffer(buffer: Buffer, fileName: string, mimeType: string, source: string): Promise<string> {
  const file = await toFile(buffer, fileName, { type: mimeType });
  return createTranscription(file, source);
}
