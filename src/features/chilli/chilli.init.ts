import { MY_USER_ID, WIFE_USER_ID } from '@core/config';
import { applyAllowlist, provideTelegramBot } from '@services/telegram';
import { BOT_CONFIG } from './chilli.config';
import { ChilliController } from './chilli.controller';
import { ChilliService } from './chilli.service';

export async function initChilli(): Promise<void> {
  const bot = provideTelegramBot(BOT_CONFIG);
  applyAllowlist(bot, [MY_USER_ID, WIFE_USER_ID]);

  const chilliService = new ChilliService();
  const chilliController = new ChilliController(chilliService, bot);

  chilliController.init();
}
