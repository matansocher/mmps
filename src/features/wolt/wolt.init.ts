import { createMongoConnection } from '@core/mongo';
import { getErrorMessage, Logger } from '@core/utils';
import { provideTelegramBot } from '@services/telegram';
import { DB_NAME, ensureRestaurantIndexes, ensureSubscriptionIndexes } from '@shared/wolt';
import { restaurantsService } from './restaurants.service';
import { WoltSchedulerService } from './wolt-scheduler.service';
import { BOT_CONFIG, KNOWN_RESTAURANT_RETENTION_MS } from './wolt.config';
import { WoltController } from './wolt.controller';

const logger = new Logger('wolt:init');
const INITIAL_SCHEDULE_DELAY_MS = 5000;

export async function initWolt(): Promise<void> {
  await createMongoConnection(DB_NAME);
  // existing duplicate active subscriptions make this fail - the bot still works, just without the guarantee
  await ensureSubscriptionIndexes().catch((err) => logger.error(`Failed to create subscription indexes: ${getErrorMessage(err)}`));
  await ensureRestaurantIndexes(KNOWN_RESTAURANT_RETENTION_MS / 1000).catch((err) => logger.error(`Failed to create restaurant indexes: ${getErrorMessage(err)}`));
  // without the saved restaurants the bot still works, it just knows only what Wolt lists right now
  await restaurantsService.loadKnownRestaurants().catch((err) => logger.error(`Failed to load known restaurants: ${getErrorMessage(err)}`));

  const bot = provideTelegramBot(BOT_CONFIG);

  const woltScheduler = new WoltSchedulerService(bot);
  const woltController = new WoltController(bot);

  woltController.init();

  setTimeout(() => {
    woltScheduler.scheduleInterval().catch((err) => logger.error(`Failed to start Wolt scheduler: ${getErrorMessage(err)}`));
  }, INITIAL_SCHEDULE_DELAY_MS);
}
