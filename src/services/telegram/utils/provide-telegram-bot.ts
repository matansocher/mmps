import { hydrate } from '@grammyjs/hydrate';
import { run, type RunnerHandle, sequentialize } from '@grammyjs/runner';
import { Bot, type Context, type MiddlewareFn } from 'grammy';
import { env } from 'node:process';
import { getErrorMessage, Logger } from '@core/utils';
import type { TelegramBotConfig } from '../types';
import { getBotToken } from './get-bot-token';
import { retryTransientErrors } from './retry-transient-errors';

const logger = new Logger('telegram:bot-factory');
const botInstances = new Map<string, Bot>();
const runnerHandles = new Map<string, RunnerHandle>();
const CONFLICT_RETRY_DELAY_MS = 5000;
const MAX_CONFLICT_RETRIES = 12;
let stopping = false;

export const provideTelegramBot = (botConfig: TelegramBotConfig): Bot => {
  const existingBot = botInstances.get(botConfig.id);
  if (existingBot) {
    return existingBot;
  }

  const botToken = env[botConfig.token];
  const token = getBotToken(botConfig.id, botToken, botConfig.forceLocal);

  if (!token) {
    throw new Error(`Bot ${botConfig.id} cannot be initialized - no token available. This should not happen as the module should not be loaded.`);
  }

  const bot = new Bot(token);
  bot.api.config.use(retryTransientErrors);
  if (botConfig.concurrentUpdates) {
    // must run before any handler: updates of different chats run in parallel, updates of the same chat stay in order
    bot.use(sequentialize((ctx) => ctx.chat?.id.toString()));
  }
  // hydrate() types its context as already hydrated, but it takes a plain one and adds the methods itself
  bot.use(hydrate() as MiddlewareFn<Context>);

  bot.catch((err) => {
    const ctx = err.ctx;
    logger.error(`Error while handling update ${ctx.update.update_id}: ${err.error}`);
  });

  const commands = Object.values(botConfig.commands || [])
    .filter((command) => !command.hide)
    .map((command) => ({ ...command, command: command.command.replace('/', '') }));
  if (commands?.length) {
    // Finite setup call - contain its rejection so it never reaches the process-wide fatal handler; failures are transient and harmless
    bot.api.setMyCommands(commands).catch(() => {});
  }

  botInstances.set(botConfig.id, bot);

  startPolling(botConfig, bot);

  logger.log(`Bot ${botConfig.id} (${botConfig.name}) initialized successfully`);

  return bot;
};

const isConflictError = (err: unknown): boolean => (err as { error_code?: number })?.error_code === 409;

// Long-running poller - its promise resolves only when the bot stops. A startup/polling rejection
// must stay contained to this bot instead of escaping to the process-wide unhandledRejection handler.
// grammY stops polling for good on 409, which happens briefly when a deploy/restart overlaps the old
// instance - retry so the bot recovers once the old instance is gone.
function startPolling(botConfig: TelegramBotConfig, bot: Bot, conflictRetries = 0): void {
  const onError = (err: unknown) => {
    if (stopping || botInstances.get(botConfig.id) !== bot) return;
    if (isConflictError(err) && conflictRetries < MAX_CONFLICT_RETRIES) {
      logger.warn(`Polling conflict for bot ${botConfig.id}, retrying in ${CONFLICT_RETRY_DELAY_MS / 1000}s (${conflictRetries + 1}/${MAX_CONFLICT_RETRIES})`);
      setTimeout(() => {
        if (!stopping && botInstances.get(botConfig.id) === bot) startPolling(botConfig, bot, conflictRetries + 1);
      }, CONFLICT_RETRY_DELAY_MS).unref();
      return;
    }
    logger.error(`Polling failed for bot ${botConfig.id}: ${getErrorMessage(err)}`);
  };

  const { allowedUpdates } = botConfig;
  if (botConfig.concurrentUpdates) {
    const runner = allowedUpdates ? run(bot, { runner: { fetch: { allowed_updates: allowedUpdates } } }) : run(bot);
    runnerHandles.set(botConfig.id, runner);
    runner.task()?.catch(onError);
  } else {
    bot.start(allowedUpdates ? { allowed_updates: allowedUpdates } : undefined).catch(onError);
  }
}

export async function stopAllTelegramBots(): Promise<void> {
  stopping = true;
  const runners = [...runnerHandles.values()].filter((runner) => runner.isRunning());
  await Promise.allSettled([...botInstances.values()].map((bot) => bot.stop()).concat(runners.map((runner) => runner.stop())));
  botInstances.clear();
  runnerHandles.clear();
}
