import type { Bot } from 'grammy';
import type { Message } from 'grammy/types';
import { MY_USER_ID } from '@core/config';
import { getErrorMessage, Logger } from '@core/utils';
import { getTranscriptionReply, parseTranscriptionCommand } from '../transcription-command';
import { setTranscriptionOff } from './mongo';

const logger = new Logger('chatbot:transcription-toggle');

export async function handleTranscriptionCommand(bot: Bot, message: Message, fromOwner: boolean): Promise<void> {
  const command = parseTranscriptionCommand(message.text ?? '', new Date(message.date * 1000));
  if (!command) return;
  const stop = command === 'stop';
  const state = stop ? 'off' : 'back on';
  const changed = await setTranscriptionOff(message.chat.id, stop);
  const confirmed = await confirmInChat(bot, message, getTranscriptionReply(stop, !changed));
  if (!changed) return;
  if (!fromOwner) await bot.api.sendMessage(MY_USER_ID, `${message.from?.first_name ?? 'The other side'} turned voice transcription ${state} in your Telegram chat.`);
  if (!confirmed) await bot.api.sendMessage(MY_USER_ID, `Voice transcription is ${state} in your Telegram chat, but I couldn't confirm it in the chat.`);
}

async function confirmInChat(bot: Bot, message: Message, reply: string): Promise<boolean> {
  try {
    await bot.api.sendMessage(message.chat.id, reply, { business_connection_id: message.business_connection_id });
    return true;
  } catch (err) {
    logger.error(`Failed to confirm a transcription command: ${getErrorMessage(err)}`);
    return false;
  }
}
