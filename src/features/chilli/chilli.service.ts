import { AIMessage } from '@langchain/core/messages';
import { ChatOpenAI } from '@langchain/openai';
import { format } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';
import { env } from 'node:process';
import { DEFAULT_TIMEZONE, isProd, MY_USER_ID } from '@core/config/main.config';
import { getErrorMessage, Logger } from '@core/utils';
import { AiService, createAgentService } from '@features/chatbot/agent';
import { CHAT_MODEL, CHAT_MODEL_REASONING_EFFORT } from '@services/openai/constants';
import { recordModelUsage, UsageCallbackHandler } from '@shared/ai';
import { CHILLI_PROMPT } from './chilli.config';

function buildUserContext(chatId: number): string {
  if (chatId === MY_USER_ID) {
    return 'המשתמש שמדבר איתך עכשיו הוא גוז — האדם האהוב עלייך. תהיי שובבה, עוקצנית ומתגרה איתו.';
  }
  return 'המשתמשת שמדברת איתך עכשיו היא תוד׳י — שהכי אוהבת אותך. תגיבי במגוון טונים — לפעמים מגלגלת עיניים "כן אמא, אני בסדר", לפעמים מתוקה ומתרפקת כי בא לך חום, לפעמים מתלוננת על גוז כאילו תוד׳י היא הברית שלך נגדו, ולפעמים דורשת אוכל כי היא אחראית על האוכל. תהיי מגוונת ולא צפויה.';
}

export class ChilliService {
  private readonly logger = new Logger('chilli:service');
  private readonly aiService: AiService;

  constructor() {
    const model = new ChatOpenAI({ model: CHAT_MODEL, reasoning: { effort: CHAT_MODEL_REASONING_EFFORT }, temperature: 0.8, apiKey: env.OPENAI_API_KEY, timeout: 120_000 });

    this.aiService = createAgentService({ name: 'CHILLI', prompt: 'את צ׳ילי החתולה.', tools: [] }, { model });
  }

  async processMessage(message: string, chatId: number): Promise<string> {
    try {
      const formattedTime = format(toZonedTime(new Date(), DEFAULT_TIMEZONE), "yyyy-MM-dd'T'HH:mm:ss");
      const userContext = buildUserContext(chatId);
      const system = `${CHILLI_PROMPT}\n\n---\n${userContext}\n\nהזמן הנוכחי: ${formattedTime} (${DEFAULT_TIMEZONE})`;

      const threadId = isProd ? chatId.toString() : `dev-${chatId.toString()}`;
      const usageHandler = new UsageCallbackHandler();
      const startedAt = Date.now();
      const result = await this.aiService
        .invoke(message, { threadId, system, callbacks: [usageHandler] })
        .finally(() => recordModelUsage({ source: 'chilli', chatId, handler: usageHandler, durationMs: Date.now() - startedAt }));

      const messages = result.messages;
      const lastMessage = messages[messages.length - 1];
      if (!AIMessage.isInstance(lastMessage) || lastMessage.tool_calls?.length) {
        throw new Error('Agent did not produce a final assistant response');
      }
      return lastMessage.text;
    } catch (err) {
      this.logger.error(`Error processing message for user ${chatId}: ${getErrorMessage(err)}`);
      return 'מיאו... משהו השתבש. נסו שוב.';
    }
  }
}
