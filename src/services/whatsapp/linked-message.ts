import { getContentType, isHostedLidUser, isHostedPnUser, isJidGroup, isLidUser, isPnUser, jidNormalizedUser, normalizeMessageContent, type WAMessage } from 'baileys';
import { createHash } from 'node:crypto';
import { personId } from './linked-contacts';
import type { WhatsAppDigestMessage } from './types';

const privateLabel = (id: string, kind: string) => `${kind} ${createHash('sha256').update(id).digest('hex').slice(0, 8)}`;

export function normalizeLinkedMessage(message: WAMessage, names: ReadonlyMap<string, string>): WhatsAppDigestMessage | undefined {
  const { remoteJid, remoteJidAlt, participant, fromMe, id } = message.key;
  if (!id || !remoteJid || !message.message || !message.messageTimestamp) return;
  const group = isJidGroup(remoteJid);
  if (!group && !isPnUser(remoteJid) && !isLidUser(remoteJid) && !isHostedLidUser(remoteJid) && !isHostedPnUser(remoteJid)) return;
  const chatId = jidNormalizedUser(isLidUser(remoteJidAlt) ? remoteJidAlt : remoteJid);
  const source = message.message.ephemeralMessage?.message ?? message.message;
  const content = normalizeMessageContent(source);
  const kind = getContentType(content);
  if (!kind || !content || kind === 'protocolMessage' || kind === 'reactionMessage' || kind === 'messageContextInfo') return;

  let text: string;
  if (
    source.viewOnceMessage ||
    source.viewOnceMessageV2 ||
    source.viewOnceMessageV2Extension ||
    content.imageMessage?.viewOnce ||
    content.videoMessage?.viewOnce ||
    content.audioMessage?.viewOnce ||
    message.key.isViewOnce
  ) {
    text = '[View-once media not processed]';
  } else {
    const body = content.conversation ?? content.extendedTextMessage?.text;
    const caption = content.imageMessage?.caption ?? content.videoMessage?.caption ?? content.documentMessage?.caption;
    text = body ?? `[${kind.replace(/Message$/, '')} not processed]${caption ? ` ${caption}` : ''}`;
  }
  if (!text.trim()) return;
  const chatName = names.get(chatId) || names.get(remoteJid) || (!group && !fromMe && message.pushName) || privateLabel(chatId, group ? 'Group' : 'Chat');
  const sender = fromMe ? 'Me' : names.get(jidNormalizedUser(participant ?? undefined)) || message.pushName || (group ? privateLabel(participant || 'unknown', 'Participant') : chatName);
  const sentAt = new Date(Number(message.messageTimestamp) * 1000);
  if (!Number.isFinite(sentAt.getTime())) return;
  const contactId = group ? undefined : personId(remoteJidAlt, remoteJid);
  return { chatId, ...(contactId && { contactId }), chatName, sender, messageId: id, fromOwner: Boolean(fromMe), sentAt, text };
}
