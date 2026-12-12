import { env } from 'node:process';
import { TelegramClient } from 'telegram';
import { LogLevel } from 'telegram/extensions/Logger.js';
import { StringSession } from 'telegram/sessions/index.js';
import { getErrorMessage, Logger } from '@core/utils';

const logger = new Logger('telegram-client:provider');
const HEALTH_CHECK_INTERVAL_MS = 5 * 60 * 1000;

let client: TelegramClient;
let healthCheckTimer: ReturnType<typeof setInterval>;

export async function provideTelegramClient(): Promise<TelegramClient> {
  if (!client) {
    const { TELEGRAM_API_ID: apiId, TELEGRAM_API_HASH: apiHash, TELEGRAM_STRING_SESSION: stringSession } = env;
    if (!apiId || !apiHash || !stringSession) {
      throw new Error('TELEGRAM_API_ID, TELEGRAM_API_HASH and TELEGRAM_STRING_SESSION must be configured');
    }
    const newClient = new TelegramClient(new StringSession(stringSession), +apiId, apiHash, {
      connectionRetries: 5,
      autoReconnect: true,
      floodSleepThreshold: 120,
      retryDelay: 2000,
    });
    newClient.setLogLevel(LogLevel.ERROR);
    try {
      await newClient.connect();
      if (!(await newClient.checkAuthorization())) throw new Error('TELEGRAM_STRING_SESSION is not authorized');
    } catch (err) {
      logger.error(`Failed to connect telegram client: ${getErrorMessage(err)}`);
      // Reset so a later call can retry with a fresh client instead of reusing a broken one.
      try {
        await newClient.disconnect();
      } catch {
        // ignore
      }
      throw err;
    }
    client = newClient;
    logger.log('Telegram client connected');
    startHealthCheck();
  }
  return client;
}

export async function disconnectTelegramClient(): Promise<void> {
  if (healthCheckTimer) {
    clearInterval(healthCheckTimer);
  }
  if (client) {
    await client.disconnect();
    logger.log('Telegram client disconnected');
  }
}

function startHealthCheck(): void {
  healthCheckTimer = setInterval(async () => {
    try {
      await client.getMe();
      logger.log('Health check passed');
    } catch (err) {
      logger.error(`Health check failed: ${getErrorMessage(err)}`);
    }
  }, HEALTH_CHECK_INTERVAL_MS);
}

process.on('SIGTERM', async () => {
  await disconnectTelegramClient();
});

process.on('SIGINT', async () => {
  await disconnectTelegramClient();
});
