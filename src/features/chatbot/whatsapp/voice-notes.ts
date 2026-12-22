import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { z } from 'zod';
import { enqueueJob, type JobHandler } from '@core/queue';
import { deleteFile } from '@core/utils';
import { getTranscriptFromAudio } from '@services/openai/utils/get-transcript-from-audio';
import { sendLinkedMessage } from '@services/whatsapp/linked-sender';
import type { WhatsAppDigestMessage, WhatsAppVoiceNote } from '@services/whatsapp/types';
import { whatsAppTranscriptionReplyJob } from '@shared/jobs';
import { claimWhatsAppTranscriptionHint, getWhatsAppContact, resumeWhatsAppVoiceTranscriptionFromChat, stopWhatsAppVoiceTranscriptionFromChat } from '@shared/whatsapp-outbox';
import { TRANSCRIPTION_HEADER } from '../secretary/secretary.config';
import { getTranscriptionReply, isRecentMessage, parseTranscriptionCommand, TRANSCRIPTION_STOP_HINT } from '../transcription-command';
import { claimVoiceNote, saveVoiceTranscript } from './digest.repository';

const MAX_SECONDS = 15 * 60;

type NotifyOwner = (text: string) => Promise<void>;
type TranscriptionReplyPayload = z.infer<typeof whatsAppTranscriptionReplyJob.schema>;

async function transcribe(audio: Buffer): Promise<string> {
  const filePath = path.join(tmpdir(), `whatsapp-${randomUUID()}.ogg`);
  try {
    await fs.writeFile(filePath, audio);
    return (await getTranscriptFromAudio(filePath, 'chatbot-whatsapp-transcription')).trim();
  } finally {
    await deleteFile(filePath);
  }
}

// Posts without asking each time, so it only runs in chats where the owner turned it on.
export async function transcribeVoiceNote({ message, original, seconds, ephemeralExpiration, download }: WhatsAppVoiceNote): Promise<void> {
  const chatId = message.contactId ?? message.chatId;
  if (seconds > MAX_SECONDS || !isRecentMessage(message.sentAt)) return;
  if (!(await getWhatsAppContact(chatId))?.transcribeVoice) return;
  if (!(await claimVoiceNote(message))) return;
  const transcript = await transcribe(await download());
  if (!transcript) return;
  await saveVoiceTranscript(message, transcript);
  const hint = (await claimWhatsAppTranscriptionHint(chatId)) ? `\n\n${TRANSCRIPTION_STOP_HINT}` : '';
  await sendLinkedMessage(chatId, `${TRANSCRIPTION_HEADER}\n${transcript}${hint}`, { ephemeralExpiration, replyTo: original });
}

// Only in chats already using transcription, so the phrases still get no reply in other chats.
async function isAlreadyInState(chatId: string, stop: boolean): Promise<boolean> {
  const contact = await getWhatsAppContact(chatId);
  return Boolean(stop ? contact?.transcriptionStoppedInChat : contact?.transcribeVoice);
}

// Switches transcription right away. The confirmation in the chat goes through the queue, so it's retried while WhatsApp is disconnected.
export async function handleTranscriptionCommand(message: WhatsAppDigestMessage, notifyOwner: NotifyOwner): Promise<void> {
  const command = parseTranscriptionCommand(message.text, message.sentAt);
  if (!command) return;
  const chatId = message.contactId ?? message.chatId;
  const stop = command === 'stop';
  const changed = stop ? await stopWhatsAppVoiceTranscriptionFromChat(chatId) : await resumeWhatsAppVoiceTranscriptionFromChat(chatId, message.fromOwner);
  const already = !changed && (await isAlreadyInState(chatId, stop));
  if (!changed && !already) return;
  await enqueueJob(whatsAppTranscriptionReplyJob, { chatId, chatName: message.chatName, stop, already }, { dedupeKey: `whatsapp-transcription-reply:${message.messageId}` });
  if (!message.fromOwner && changed) await notifyOwner(`${message.sender} turned voice transcription ${stop ? 'off' : 'back on'} in the WhatsApp chat "${message.chatName}".`);
}

export function createTranscriptionReplyHandler(notifyOwner: NotifyOwner): JobHandler<TranscriptionReplyPayload> {
  return {
    run: ({ chatId, stop, already }) => sendLinkedMessage(chatId, getTranscriptionReply(stop, already)),
    onDead: ({ chatName, stop }) => notifyOwner(`Voice transcription is ${stop ? 'off' : 'back on'} in the WhatsApp chat "${chatName}", but I couldn't confirm it in the chat.`),
  };
}
