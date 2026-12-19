import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { ChatOpenAI } from '@langchain/openai';
import { endOfDay, format, startOfDay } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { env } from 'node:process';
import { z } from 'zod';
import { DEFAULT_TIMEZONE, WIFE_USER_ID } from '@core/config';
import { getErrorMessage, Logger } from '@core/utils';
import { CHAT_MODEL, CHAT_MODEL_REASONING_EFFORT } from '@services/openai/constants';
import { recordModelUsage, UsageCallbackHandler } from '@shared/ai';
import { deleteMessagesBefore, getMessagesForChatBetween, saveMessage, type SecretaryMessage, type SecretarySummaryAction } from './mongo';
import { OWNER_NAME, SUMMARY_PROMPT } from './secretary.config';

const summarySchema = z.object({
  summary: z.string().describe('The prose end-of-day briefing for this chat'),
  actions: z
    .array(
      z.object({
        type: z.enum(['calendar', 'reminder']).describe('The kind of action'),
        label: z.string().describe('Short button label in the conversation language, starting with an emoji (📅 calendar, ⏰ reminder)'),
        instruction: z.string().describe('Precise imperative for an assistant to execute, with absolute date and time'),
      }),
    )
    .describe('Concrete one-tap calendar/reminder actions grounded in the conversation; empty if none'),
});

export type DailySummary = {
  readonly chatId: number;
  readonly summary: string;
  readonly actions: SecretarySummaryAction[];
};

// Build the day window [00:00, next 00:00) in the project timezone.
const todayWindow = () => {
  const nowLocal = toZonedTime(new Date(), DEFAULT_TIMEZONE);
  const start = fromZonedTime(startOfDay(nowLocal), DEFAULT_TIMEZONE);
  const end = fromZonedTime(endOfDay(nowLocal), DEFAULT_TIMEZONE);
  return { start, end };
};

export class SecretaryMessageService {
  private readonly logger = new Logger('chatbot:secretary-message');
  private readonly model: ChatOpenAI;

  constructor() {
    this.model = new ChatOpenAI({ model: CHAT_MODEL, reasoning: { effort: CHAT_MODEL_REASONING_EFFORT }, temperature: 0.4, apiKey: env.OPENAI_API_KEY, timeout: 120_000 });
  }

  // Persist a single message (either side) for later daily summarization.
  async storeMessage(data: { chatId: number; fromOwner: boolean; text: string; transcribed?: boolean; senderName?: string; senderUsername?: string }): Promise<void> {
    const { chatId, fromOwner, text, transcribed = false, senderName, senderUsername } = data;
    await saveMessage({ chatId, fromOwner, text, transcribed, senderName, senderUsername });
  }

  // Delete persisted messages older than the cutoff, after the daily summaries have been sent.
  async clearMessagesBefore(cutoff: Date): Promise<number> {
    return deleteMessagesBefore(cutoff);
  }

  // Whether there was any conversation with the given chat today (project timezone).
  async hasSpokenWithChatToday(chatId: number): Promise<boolean> {
    const { start, end } = todayWindow();
    const messages = await getMessagesForChatBetween(chatId, start, end);
    return messages.length > 0;
  }

  // Generate and return one summary (with extracted actions) per chat that had activity today.
  async buildDailySummaries(): Promise<DailySummary[]> {
    const { start, end } = todayWindow();

    const summaries: DailySummary[] = [];
    const chatId = WIFE_USER_ID;
    const messages = await getMessagesForChatBetween(chatId, start, end);
    if (messages.length === 0) return summaries;
    const result = await this.summarizeChat(messages);
    if (result) summaries.push({ chatId, ...result });
    return summaries;
  }

  private async summarizeChat(messages: SecretaryMessage[]): Promise<{ summary: string; actions: SecretarySummaryAction[] } | null> {
    try {
      const other = messages.find((m) => !m.fromOwner);
      const otherName = other?.senderName || other?.senderUsername || `chat ${messages[0].chatId}`;
      const nowLocal = toZonedTime(new Date(), DEFAULT_TIMEZONE);
      const dateStr = format(nowLocal, 'dd/MM/yyyy');
      const generatedAt = format(nowLocal, 'yyyy-MM-dd HH:mm');

      const transcript = messages.map((m) => `${m.fromOwner ? OWNER_NAME : otherName}: ${m.text}`).join('\n');
      const userPrompt = `Conversation with ${otherName} on ${dateStr} (use this date to resolve relative dates). Briefing generated at ${generatedAt} (${DEFAULT_TIMEZONE}); exclude actions due at or before this time:\n\n${transcript}`;

      const structured = this.model.withStructuredOutput(summarySchema, { name: 'daily_summary' });
      const usageHandler = new UsageCallbackHandler();
      const startedAt = Date.now();
      const result = await structured
        .invoke([new SystemMessage(SUMMARY_PROMPT), new HumanMessage(userPrompt)], { callbacks: [usageHandler] })
        .finally(() => recordModelUsage({ source: 'chatbot-secretary-summary', chatId: messages[0]?.chatId, handler: usageHandler, durationMs: Date.now() - startedAt }));

      const body = result.summary.trim();
      const summary = `🗒️ Daily summary — ${otherName} (${dateStr})\n\n${body}`;
      return { summary, actions: (result.actions ?? []) as SecretarySummaryAction[] };
    } catch (err) {
      this.logger.error(`Failed to summarize chat ${messages[0]?.chatId}: ${getErrorMessage(err)}`);
      return null;
    }
  }
}
