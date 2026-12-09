import { config } from 'dotenv';
import { Bot, GrammyError } from 'grammy';
import { join } from 'node:path';
import { argv, cwd, env } from 'node:process';
import { getErrorMessage, Logger } from '@core/utils';
import { retryTransientErrors } from '@services/telegram';
import { BOT_CONFIG } from '../wolt.config';

const logger = new Logger('wolt:script:broadcast');

// Comma-separated chat ids to send to, e.g. WOLT_BROADCAST_CHAT_IDS=123456789,987654321 - kept out of the repo on purpose.
function getChatIds(): number[] {
  return (env.WOLT_BROADCAST_CHAT_IDS ?? '')
    .split(',')
    .map((id) => Number(id.trim()))
    .filter((id) => Number.isInteger(id) && id !== 0);
}

// The message to send. Edit before running.
const MESSAGE = [
  'היי! 👋',
  'הייתה תקלה זמנית בבוט שבגללה חלק מהחיפושים וההתראות לא עבדו כמו שצריך.',
  'התקלה תוקנה והכל חזר לפעול כרגיל 🙏',
  'מצטערים על אי הנוחות!',
  'תמיד פתוחים לשמוע הצעות לשיפור הבוט, אפשר ללחוץ על צור קשר ותגיעו לדבר איתנו 😁',
].join('\n');

// ~20 messages/sec, comfortably under Telegram's bulk broadcast limit.
const DELAY_BETWEEN_MESSAGES_MS = 50;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendToUser(bot: Bot, chatId: number): Promise<'sent' | 'blocked' | 'failed'> {
  try {
    await bot.api.sendMessage(chatId, MESSAGE);
    return 'sent';
  } catch (err) {
    if (err instanceof GrammyError) {
      if (err.error_code === 403) {
        return 'blocked'; // user blocked the bot or chat no longer exists
      }
      if (err.error_code === 429) {
        const retryAfter = err.parameters?.retry_after ?? 1;
        await sleep((retryAfter + 1) * 1000);
        try {
          await bot.api.sendMessage(chatId, MESSAGE);
          return 'sent';
        } catch (retryErr) {
          logger.error(`Retry failed for chatId ${chatId}: ${getErrorMessage(retryErr)}`);
          return 'failed';
        }
      }
    }
    logger.error(`Failed to send broadcast to chatId ${chatId}: ${getErrorMessage(err)}`);
    return 'failed';
  }
}

async function main(): Promise<void> {
  config({ path: join(cwd(), '.env.serve') }); // no-op on Heroku, where env is already populated

  const token = env[BOT_CONFIG.token];
  if (!token) {
    throw new Error(`Missing ${BOT_CONFIG.token} in env`);
  }

  const bot = new Bot(token); // bare API client - no bot.start(), so it never conflicts with the live bot's polling
  bot.api.config.use(retryTransientErrors);

  // Pass a chat id as an argument for a dry run to a single user; pass nothing to send to all WOLT_BROADCAST_CHAT_IDS.
  const dryRunChatId = argv[2] ? Number(argv[2]) : null;
  const targets = dryRunChatId !== null ? [dryRunChatId] : getChatIds();
  if (!targets.length) {
    logger.log('No chat ids to send to. Set WOLT_BROADCAST_CHAT_IDS (or pass a chat id argument) and re-run.');
    return;
  }

  logger.log(`Broadcasting to ${targets.length} user(s)${dryRunChatId !== null ? ' [DRY RUN]' : ''}...`);

  const tally = { sent: 0, blocked: 0, failed: 0 };
  for (const chatId of targets) {
    const result = await sendToUser(bot, chatId);
    tally[result] += 1;
    await sleep(DELAY_BETWEEN_MESSAGES_MS);
  }

  logger.log(`Done. sent=${tally.sent} blocked=${tally.blocked} failed=${tally.failed}`);
}

main().catch((err) => logger.error(`${getErrorMessage(err)}`));
