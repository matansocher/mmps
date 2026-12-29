// After downtime old messages are delivered too. Acting on those in the chat would come out of nowhere.
const MAX_AGE_MS = 15 * 60_000;
// Sent as the whole message, in a WhatsApp chat or the owner's Telegram chat with their wife, to stop transcription there or turn it back on.
const STOP_PHRASE = 'הפסק תמלול';
const RESUME_PHRASE = 'הפעל תמלול';
const STOPPED_REPLY = `🔇 התמלול של הודעות קוליות כובה בשיחה הזו. כדי להפעיל אותו שוב, שלחו: ${RESUME_PHRASE}`;
const RESUMED_REPLY = `🔊 התמלול של הודעות קוליות הופעל בשיחה הזו. כדי לעצור אותו, שלחו: ${STOP_PHRASE}`;
const ALREADY_STOPPED_REPLY = `🔇 התמלול של הודעות קוליות כבר כבוי בשיחה הזו. כדי להפעיל אותו שוב, שלחו: ${RESUME_PHRASE}`;
const ALREADY_ON_REPLY = `🔊 התמלול של הודעות קוליות כבר פועל בשיחה הזו. כדי לעצור אותו, שלחו: ${STOP_PHRASE}`;
// Added to the first transcript in each chat only, so people learn they can stop it without seeing it every time.
export const TRANSCRIPTION_STOP_HINT = `לא רוצים תמלול בשיחה הזו? שלחו: ${STOP_PHRASE}`;

export type TranscriptionCommand = 'stop' | 'resume';

export const isRecentMessage = (sentAt: Date): boolean => Date.now() - sentAt.getTime() <= MAX_AGE_MS;

export function parseTranscriptionCommand(text: string, sentAt: Date): TranscriptionCommand | null {
  const phrase = text
    .replace(/\p{Cf}/gu, '') // invisible characters, like the right-to-left mark some keyboards add to Hebrew
    .trim()
    .replace(/[\s.!?,]+$/u, '')
    .replace(/\s+/gu, ' ');
  if (!isRecentMessage(sentAt)) return null;
  if (phrase === STOP_PHRASE) return 'stop';
  return phrase === RESUME_PHRASE ? 'resume' : null;
}

export function getTranscriptionReply(stop: boolean, already = false): string {
  if (stop) return already ? ALREADY_STOPPED_REPLY : STOPPED_REPLY;
  return already ? ALREADY_ON_REPLY : RESUMED_REPLY;
}
