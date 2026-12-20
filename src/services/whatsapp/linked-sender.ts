import type { WAMessage, WAMessageContent, WASocket } from 'baileys';

const MAX_REMEMBERED_MESSAGES = 100;
const PHONE_SUFFIX = '@s.whatsapp.net';

type SenderSocket = Pick<WASocket, 'sendMessage' | 'onWhatsApp' | 'groupFetchAllParticipating'>;

type SendOptions = {
  readonly ephemeralExpiration?: number;
  readonly replyTo?: WAMessage;
};

export type LinkedGroup = {
  readonly chatId: string;
  readonly name: string;
  readonly memberIds: string[]; // includes the owner
};

let activeSocket: SenderSocket | null = null;
// Recipients whose device failed to decrypt a message ask for it again, sometimes after a reconnect.
const sentMessages = new Map<string, WAMessageContent>();

// Thrown only when nothing was handed to WhatsApp, so trying again cannot send a duplicate.
export class WhatsAppNotSentError extends Error {
  override readonly name = 'WhatsAppNotSentError';
}

export function setActiveSocket(socket: SenderSocket | null): void {
  activeSocket = socket;
}

export function getSentMessage(messageId: string | null | undefined): WAMessageContent | undefined {
  return messageId ? sentMessages.get(messageId) : undefined;
}

async function assertRegistered(socket: SenderSocket, chatId: string): Promise<void> {
  let matches: Awaited<ReturnType<SenderSocket['onWhatsApp']>>;
  try {
    matches = await socket.onWhatsApp(chatId);
  } catch {
    throw new WhatsAppNotSentError('Could not reach WhatsApp to check the recipient.');
  }
  if (!matches?.some(({ exists }) => exists)) throw new WhatsAppNotSentError('This phone number is not on WhatsApp.');
}

export async function sendLinkedMessage(chatId: string, text: string, { ephemeralExpiration, replyTo }: SendOptions = {}): Promise<void> {
  if (!activeSocket) throw new WhatsAppNotSentError('WhatsApp is not connected right now.');
  const socket = activeSocket;
  if (chatId.endsWith(PHONE_SUFFIX)) await assertRegistered(socket, chatId);
  // A direct chat can arrive under the person's hidden id. Without chatId here, the quote would be marked as coming from another chat.
  const quoted = replyTo && { ...replyTo, key: { ...replyTo.key, remoteJid: chatId } };
  const sent = await socket.sendMessage(chatId, { text }, { ...(ephemeralExpiration && { ephemeralExpiration }), ...(quoted && { quoted }) });
  if (!sent?.key.id || !sent.message) throw new Error('WhatsApp did not return the sent message');
  sentMessages.set(sent.key.id, sent.message);
  const [oldest] = sentMessages.keys();
  if (sentMessages.size > MAX_REMEMBERED_MESSAGES) sentMessages.delete(oldest);
}

// Groups the owner can write in, with members identified the same way as saved contacts.
export async function listLinkedGroups(): Promise<LinkedGroup[]> {
  if (!activeSocket) throw new Error('WhatsApp is not connected right now.');
  const groups = Object.values(await activeSocket.groupFetchAllParticipating());
  return groups
    .filter(({ announce, isCommunity }) => !announce && !isCommunity)
    .map(({ id, subject, participants }) => ({
      chatId: id,
      name: subject,
      memberIds: participants.map((member) => [member.phoneNumber, member.id].find((memberId) => memberId?.endsWith(PHONE_SUFFIX)) ?? member.id),
    }));
}
