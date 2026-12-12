import type { Context } from 'grammy';
import type { Audio, Document, PhotoSize, Sticker, Video, Voice } from 'grammy/types';
import type { UserDetails } from '../types';
import { getUserDetails } from './get-user-details';

export type MessageData = {
  readonly chatId: number;
  readonly messageId: number;
  readonly replyToMessageId: number | null;
  readonly replyToMessageText: string | null;
  readonly isGroup: boolean;
  readonly userDetails: UserDetails;
  readonly text: string;
  readonly audio: Audio | Voice | null;
  readonly video: Video | null;
  readonly photo: PhotoSize[] | Sticker | null;
  readonly file: Document | null;
  readonly date: number;
  readonly location: {
    readonly lat: number | null;
    readonly lon: number | null;
  };
};

export function getMessageData(ctx: Context): MessageData {
  const message = ctx.message ?? ctx.editedMessage;
  if (!message) throw new Error(`Telegram update ${ctx.update.update_id} has no message`);
  const userDetails = getUserDetails(ctx);
  return {
    chatId: userDetails.chatId,
    messageId: message.message_id,
    replyToMessageId: message.reply_to_message?.message_id ?? null,
    replyToMessageText: message.reply_to_message?.text ?? null,
    isGroup: message.chat.type === 'group' || message.chat.type === 'supergroup',
    userDetails,
    text: message.text ?? message.caption ?? '',
    audio: message.audio ?? message.voice ?? null,
    video: message.video ?? null,
    photo: message.photo ?? message.sticker ?? null,
    file: message.document ?? null,
    date: message.date,
    location: {
      lat: message.location?.latitude ?? null,
      lon: message.location?.longitude ?? null,
    },
  };
}
