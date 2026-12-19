import fs from 'fs';
import { toFile } from 'openai';
import path from 'path';
import { createTranscription } from './create-transcription';

// Telegram voice notes are saved as `.oga`, which the transcription API rejects by extension even though the content is plain Ogg/Opus.
const EXTENSION_ALIASES: Record<string, string> = { '.oga': '.ogg', '.opus': '.ogg' };

export function getTranscriptionFileName(audioFilePath: string): string {
  const { name, ext } = path.parse(audioFilePath);
  const normalizedExt = EXTENSION_ALIASES[ext.toLowerCase()] ?? ext;
  return `${name}${normalizedExt}`;
}

export async function getTranscriptFromAudio(audioFilePath: string, source: string): Promise<string> {
  const file = await toFile(fs.createReadStream(audioFilePath), getTranscriptionFileName(audioFilePath));
  return createTranscription(file, source);
}
