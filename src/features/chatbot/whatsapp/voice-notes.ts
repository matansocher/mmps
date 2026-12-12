import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deleteFile } from '@core/utils';
import { getTranscriptFromAudio } from '@services/openai/utils/get-transcript-from-audio';
import { sendLinkedMessage } from '@services/whatsapp/linked-sender';
import type { WhatsAppVoiceNote } from '@services/whatsapp/types';
import { getWhatsAppContact } from '@shared/whatsapp-outbox';
import { TRANSCRIPTION_HEADER } from '../secretary/secretary.config';
import { claimVoiceNote, saveVoiceTranscript } from './digest.repository';

const MAX_SECONDS = 15 * 60;
// After downtime WhatsApp delivers old messages too. Transcribing those into the chat would come out of nowhere.
const MAX_AGE_MS = 15 * 60_000;

async function transcribe(audio: Buffer): Promise<string> {
  const filePath = path.join(tmpdir(), `whatsapp-${randomUUID()}.ogg`);
  try {
    await fs.writeFile(filePath, audio);
    return (await getTranscriptFromAudio(filePath)).trim();
  } finally {
    await deleteFile(filePath);
  }
}

// Posts without asking each time, so it only runs in chats where the owner turned it on.
export async function transcribeVoiceNote({ message, seconds, ephemeralExpiration, download }: WhatsAppVoiceNote): Promise<void> {
  const chatId = message.contactId ?? message.chatId;
  if (seconds > MAX_SECONDS || Date.now() - message.sentAt.getTime() > MAX_AGE_MS) return;
  if (!(await getWhatsAppContact(chatId))?.transcribeVoice) return;
  if (!(await claimVoiceNote(message))) return;
  const transcript = await transcribe(await download());
  if (!transcript) return;
  await saveVoiceTranscript(message, transcript);
  await sendLinkedMessage(chatId, `${TRANSCRIPTION_HEADER}\n${transcript}`, ephemeralExpiration);
}
