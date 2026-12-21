import { downloadMediaMessage, normalizeMessageContent, type WAMessage, type WASocket } from 'baileys';
import { WHATSAPP_SOCKET_OPTIONS } from './auth';
import type { WhatsAppDigestMessage, WhatsAppVoiceNote } from './types';

// Recorded voice notes only, not audio files. View-once recordings stay private.
export function toVoiceNote(item: WAMessage, message: WhatsAppDigestMessage, socket: Pick<WASocket, 'updateMediaMessage'>): WhatsAppVoiceNote | undefined {
  const source = item.message?.ephemeralMessage?.message ?? item.message;
  if (!source || source.viewOnceMessage || source.viewOnceMessageV2 || source.viewOnceMessageV2Extension || item.key.isViewOnce) return;
  const audio = normalizeMessageContent(source)?.audioMessage;
  if (!audio?.ptt || audio.viewOnce) return;
  const expiration = audio.contextInfo?.expiration;
  return {
    message,
    original: item,
    seconds: audio.seconds ?? 0,
    ...(expiration && { ephemeralExpiration: expiration }),
    download: async () => downloadMediaMessage(item, 'buffer', {}, { logger: WHATSAPP_SOCKET_OPTIONS.logger, reuploadRequest: socket.updateMediaMessage }),
  };
}
