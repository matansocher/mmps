import { TelegramClient } from 'telegram';
import type { Entity, EntityLike } from 'telegram/define';
import { NewMessage, type NewMessageEvent } from 'telegram/events/index.js';
import { getErrorMessage, Logger } from '@core/utils';
import { EXCLUDED_CHANNELS } from '../constants';
import { provideTelegramClient } from '../provide-telegram-client';

const logger = new Logger('telegram-client:listener');

type ListenerOptions = {
  readonly conversationsIds?: string[];
  // By default the listener captures incoming messages from others. Set true to also capture your own.
  readonly includeOutgoing?: boolean;
};

export type TelegramMessage = {
  readonly id: string;
  readonly userId?: string;
  readonly channelId: string;
  readonly date: number;
  readonly text: string;
  readonly isVoice: boolean;
  voice?: {
    readonly fileName: string;
  };
};

export type ConversationDetails = {
  readonly id: string;
  readonly createdDate: number | null;
  readonly title: string | null;
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly userName: string | null;
};

export type SenderDetails = {
  readonly id: string;
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly userName: string | null;
};

function extractMessageData(event: NewMessageEvent): TelegramMessage {
  const message = event.message;
  let peerId = '';
  if (message.peerId) {
    if ('channelId' in message.peerId) {
      peerId = message.peerId.channelId.toString();
    } else if ('chatId' in message.peerId) {
      peerId = message.peerId.chatId.toString();
    } else if ('userId' in message.peerId) {
      peerId = message.peerId.userId.toString();
    }
  }

  return {
    id: message.id.toString(),
    userId: message.senderId?.toString(),
    channelId: peerId,
    date: message.date,
    text: message.text,
    isVoice: (message.media as any)?.voice ?? false,
  };
}

function toConversationDetails(entity: Entity): ConversationDetails {
  return {
    id: entity.id.toString(),
    createdDate: 'date' in entity ? entity.date : null,
    title: 'title' in entity ? entity.title : null,
    firstName: 'firstName' in entity ? (entity.firstName ?? null) : null,
    lastName: 'lastName' in entity ? (entity.lastName ?? null) : null,
    userName: 'username' in entity ? (entity.username ?? null) : null,
  };
}

export async function getConversationDetails(telegramClient: TelegramClient, entityId: EntityLike): Promise<ConversationDetails | null> {
  const entity = await telegramClient.getEntity(entityId).catch((err) => {
    logger.error(`Failed to get conversation details for entity ${entityId}: ${getErrorMessage(err)}`);
    return null;
  });
  return entity && toConversationDetails(entity);
}

async function getSenderDetails(telegramClient: TelegramClient, userId: string): Promise<SenderDetails | null> {
  const user = await telegramClient.getEntity(userId).catch((err) => {
    logger.error(`Failed to get sender details for user ${userId}: ${getErrorMessage(err)}`);
    return null;
  });
  if (!user) return null;
  const { id, firstName, lastName, userName } = toConversationDetails(user);
  return { id, firstName, lastName, userName };
}

type ListenCallback = (message: TelegramMessage, details: ConversationDetails, sender: SenderDetails | null) => void | Promise<void>;

export async function listen({ conversationsIds = [], includeOutgoing = false }: ListenerOptions, callback: ListenCallback) {
  let telegramClient: TelegramClient;
  try {
    telegramClient = await provideTelegramClient();
    await telegramClient.getDialogs({});
    logger.log('Loaded dialogs into entity cache');
  } catch (err) {
    logger.error(`Failed to start telegram client listener: ${getErrorMessage(err)}`);
    return;
  }

  telegramClient.addEventHandler(
    async (event: NewMessageEvent) => {
      try {
        const messageData = extractMessageData(event);
        logger.debug(`Event received: channelId=${messageData?.channelId} userId=${messageData?.userId} isVoice=${messageData?.isVoice} hasText=${!!messageData?.text}`);
        if (!messageData?.text && !messageData?.isVoice) {
          return;
        }

        const channelId = messageData.channelId;
        const userId = messageData.userId;
        if (conversationsIds.length && !conversationsIds.includes(channelId) && !(userId && conversationsIds.includes(userId))) {
          logger.debug(`Filtered out message: channelId=${channelId} userId=${userId} (not in conversationsIds)`);
          return;
        }

        const chat = await event.message.getChat();
        const entityId = chat ?? event.message.peerId ?? userId;
        if (!entityId) {
          logger.warn('No entityId found in message');
          return;
        }
        const channelDetails = chat ? toConversationDetails(chat) : await getConversationDetails(telegramClient, entityId);
        if (!channelDetails?.id) {
          logger.warn(`No conversation details found for channelId: ${channelId}, userId: ${userId}`);
          return;
        }
        if (EXCLUDED_CHANNELS.some((excludedChannel) => channelDetails.id.includes(excludedChannel))) {
          return;
        }
        const senderDetails = userId ? await getSenderDetails(telegramClient, userId) : null;
        await callback(messageData, channelDetails, senderDetails);
      } catch (err) {
        logger.error(`Error handling telegram event: ${getErrorMessage(err)}`);
      }
    },
    new NewMessage(includeOutgoing ? {} : { incoming: true }),
  );
}
