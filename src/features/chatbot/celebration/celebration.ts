import type { Bot } from 'grammy';
import { getErrorMessage, Logger } from '@core/utils';
import { getNewStreakRecord } from '@shared/trainer';
import type { ToolResult } from '../types';

const logger = new Logger('chatbot:celebration');

// Telegram's built-in full-screen confetti (🎉). Effects work in private chats only.
export const CONFETTI_EFFECT_ID = '5046509860389126442';

type SendOptions = Omit<NonNullable<Parameters<Bot['api']['sendMessage']>[2]>, 'message_effect_id'>;

// Kept for real wins only: a workout record or a birthday. The message matters more than the confetti, so it is sent either way.
export async function sendCelebration(bot: Bot, chatId: number, text: string, options: SendOptions = {}): Promise<void> {
  try {
    await bot.api.sendMessage(chatId, text, { ...options, message_effect_id: CONFETTI_EFFECT_ID });
  } catch (err) {
    logger.warn(`Failed to send a message with confetti, sending it plain: ${getErrorMessage(err)}`);
    await bot.api.sendMessage(chatId, text, options);
  }
}

// Call it right after today's workout was logged for the first time.
export async function celebrateStreakRecord(bot: Bot, chatId: number): Promise<void> {
  try {
    const days = await getNewStreakRecord(chatId);
    if (days) await sendCelebration(bot, chatId, `🏆 ${days} ימי אימון ברצף! זה השיא החדש שלך.`);
  } catch (err) {
    logger.error(`Failed to celebrate a workout streak: ${getErrorMessage(err)}`);
  }
}

// True when the agent logged a workout in this turn that extended the record.
export function hasLoggedRecordWorkout(toolResults: readonly ToolResult[]): boolean {
  return toolResults.some(({ toolName, data }) => toolName === 'exercise_tracker' && data?.stats?.brokeRecord === true);
}
