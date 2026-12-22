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
import { claimVoiceNote, saveVoiceTranscript } from './digest.repository';

const MAX_SECONDS = 15 * 60;
// After downtime WhatsApp delivers old messages too. Transcribing those into the chat would come out of nowhere.
const MAX_AGE_MS = 15 * 60_000;
// Anyone in a chat can send these, as the whole message, to stop transcription there or turn it back on. The owner can also turn it on in any chat.
const STOP_PHRASE = 'עצור תמלול';
const RESUME_PHRASE = 'הפעל תמלול';
const STOPPED_REPLY = `🔇 התמלול של הודעות קוליות כובה בשיחה הזו. כדי להפעיל אותו שוב, שלחו: ${RESUME_PHRASE}`;
const RESUMED_REPLY = `🔊 התמלול של הודעות קוליות הופעל בשיחה הזו. כדי לעצור אותו, שלחו: ${STOP_PHRASE}`;
const ALREADY_STOPPED_REPLY = `🔇 התמלול של הודעות קוליות כבר כבוי בשיחה הזו. כדי להפעיל אותו שוב, שלחו: ${RESUME_PHRASE}`;
const ALREADY_ON_REPLY = `🔊 התמלול של הודעות קוליות כבר פועל בשיחה הזו. כדי לעצור אותו, שלחו: ${STOP_PHRASE}`;
// Added to the first transcript in each chat only, so people learn they can stop it without seeing it every time.
const STOP_HINT = `לא רוצים תמלול בשיחה הזו? שלחו: ${STOP_PHRASE}`;

type NotifyOwner = (text: string) => Promise<void>;
type TranscriptionReplyPayload = z.infer<typeof whatsAppTranscriptionReplyJob.schema>;

const isRecent = (message: WhatsAppDigestMessage) => Date.now() - message.sentAt.getTime() <= MAX_AGE_MS;
const toCommand = (text: string) =>
  text
    .trim()
    .replace(/[\s.!?,]+$/u, '')
    .replace(/\s+/gu, ' ');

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
  if (seconds > MAX_SECONDS || !isRecent(message)) return;
  if (!(await getWhatsAppContact(chatId))?.transcribeVoice) return;
  if (!(await claimVoiceNote(message))) return;
  const transcript = await transcribe(await download());
  if (!transcript) return;
  await saveVoiceTranscript(message, transcript);
  const hint = (await claimWhatsAppTranscriptionHint(chatId)) ? `\n\n${STOP_HINT}` : '';
  await sendLinkedMessage(chatId, `${TRANSCRIPTION_HEADER}\n${transcript}${hint}`, { ephemeralExpiration, replyTo: original });
}

// Only in chats already using transcription, so the phrases still get no reply in other chats.
async function isAlreadyInState(chatId: string, stop: boolean): Promise<boolean> {
  const contact = await getWhatsAppContact(chatId);
  return Boolean(stop ? contact?.transcriptionStoppedInChat : contact?.transcribeVoice);
}

// Switches transcription right away. The confirmation in the chat goes through the queue, so it's retried while WhatsApp is disconnected.
export async function handleTranscriptionCommand(message: WhatsAppDigestMessage, notifyOwner: NotifyOwner): Promise<void> {
  const command = toCommand(message.text);
  if ((command !== STOP_PHRASE && command !== RESUME_PHRASE) || !isRecent(message)) return;
  const chatId = message.contactId ?? message.chatId;
  const stop = command === STOP_PHRASE;
  const changed = stop ? await stopWhatsAppVoiceTranscriptionFromChat(chatId) : await resumeWhatsAppVoiceTranscriptionFromChat(chatId, message.fromOwner);
  const already = !changed && (await isAlreadyInState(chatId, stop));
  if (!changed && !already) return;
  await enqueueJob(whatsAppTranscriptionReplyJob, { chatId, chatName: message.chatName, stop, already }, { dedupeKey: `whatsapp-transcription-reply:${message.messageId}` });
  if (!message.fromOwner && changed) await notifyOwner(`${message.sender} turned voice transcription ${stop ? 'off' : 'back on'} in the WhatsApp chat "${message.chatName}".`);
}

function replyFor(stop: boolean, already = false): string {
  if (stop) return already ? ALREADY_STOPPED_REPLY : STOPPED_REPLY;
  return already ? ALREADY_ON_REPLY : RESUMED_REPLY;
}

export function createTranscriptionReplyHandler(notifyOwner: NotifyOwner): JobHandler<TranscriptionReplyPayload> {
  return {
    run: ({ chatId, stop, already }) => sendLinkedMessage(chatId, replyFor(stop, already)),
    onDead: ({ chatName, stop }) => notifyOwner(`Voice transcription is ${stop ? 'off' : 'back on'} in the WhatsApp chat "${chatName}", but I couldn't confirm it in the chat.`),
  };
}
