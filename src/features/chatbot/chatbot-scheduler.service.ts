import type { Bot } from 'grammy';
import cron from 'node-cron';
import { env } from 'node:process';
import { DEFAULT_TIMEZONE } from '@core/config';
import { getErrorMessage, Logger } from '@core/utils';
import { ChatbotService } from './chatbot.service';
import {
  birthdayReminder,
  dailySummary,
  earthquakeMonitor,
  emailCleanup,
  emailEventSuggest,
  exerciseReminder,
  flightTrafficCheck,
  footballUpdate,
  gamePriceCheck,
  gameReleaseCheck,
  gameReleaseDigest,
  hotelPriceCheck,
  makavdiaUpdate,
  modelPricingCheck,
  polymarketUpdate,
  rainRadarAlert,
  reminderCheck,
  secretaryCheckIn,
  secretaryDailyDigest,
  socialMediaCollect,
  socialMediaDigest,
  sportsCalendar,
  spotifyPodcastUpdate,
  upcomingEventAlert,
  usageSummary,
  weeklyExerciseSummary,
} from './schedulers';
import { LOOKBACK_MINUTES } from './schedulers/earthquake-monitor';
import type { SecretaryMessageService } from './secretary';
import { suggestEventMessages, suggestFollowUps, suggestUnansweredReplies } from './whatsapp-suggestions';

const logger = new Logger('chatbot:scheduler');

function createSchedule(expression: string, handler: () => Promise<void>): void {
  const onError = (err: unknown) => logger.error(`Scheduled task failed: ${getErrorMessage(err)}`);
  cron.schedule(expression, () => handler().catch(onError), { timezone: DEFAULT_TIMEZONE });
}

export class ChatbotSchedulerService {
  constructor(
    private readonly chatbotService: ChatbotService,
    private readonly bot: Bot,
    private readonly secretaryMessageService: SecretaryMessageService,
  ) {}

  init(): void {
    if (env.WHATSAPP_DIGEST_ENABLED === 'true') {
      createSchedule('0 0,9,12,15,18,21 * * *', async () => {
        const { sendPendingWhatsAppDigests } = await import('./whatsapp');
        await sendPendingWhatsAppDigests(this.bot);
      });
      createSchedule('0 8 * * *', async () => suggestEventMessages(this.bot, this.chatbotService));
      createSchedule('0 20 * * *', async () => suggestFollowUps(this.bot, this.chatbotService));
      createSchedule('14 */3 * * *', async () => suggestUnansweredReplies(this.bot, this.chatbotService));
    }
    createSchedule(`00 23 * * *`, async () => dailySummary(this.bot, this.chatbotService));

    createSchedule(`00 18 * * *`, async () => birthdayReminder(this.bot, this.chatbotService));

    createSchedule(`59 12,23 * * *`, async () => footballUpdate(this.bot, this.chatbotService));

    createSchedule(`30 9 * * *`, async () => makavdiaUpdate(this.bot, this.chatbotService));

    createSchedule(`00 10 * * 0,3`, async () => sportsCalendar(this.bot, this.chatbotService));

    createSchedule(`0 19 * * *`, async () => exerciseReminder(this.bot, this.chatbotService));

    createSchedule(`0 22 * * 6`, async () => weeklyExerciseSummary(this.bot, this.chatbotService));

    createSchedule(`30 22 * * 6`, async () => usageSummary(this.bot, this.chatbotService));

    createSchedule(`00 12,20 * * *`, async () => {
      // Sequential so suspected spam is flagged before scanning the inbox for events.
      await emailCleanup(this.bot, this.chatbotService);
      await emailEventSuggest(this.bot, this.chatbotService);
    });

    createSchedule(`0 10 1 * *`, async () => modelPricingCheck(this.bot));

    createSchedule(`*/15 * * * *`, async () => reminderCheck(this.bot, this.chatbotService));

    createSchedule(`*/15 * * * *`, async () => upcomingEventAlert(this.bot, this.chatbotService));

    createSchedule(`*/${LOOKBACK_MINUTES} * * * *`, async () => earthquakeMonitor(this.bot));

    createSchedule(`5 16 * * 1`, async () => polymarketUpdate(this.bot, this.chatbotService));

    createSchedule(`6 9-22 * * *`, async () => spotifyPodcastUpdate(this.bot));

    createSchedule(`30 11,15,19,23 * * *`, async () => socialMediaCollect(['twitter', 'youtube']));

    createSchedule(`30 18 * * *`, async () => socialMediaCollect(['tiktok']));

    createSchedule(`30 * * * *`, async () => socialMediaCollect(['telegram']));

    createSchedule(`45 22 * * *`, async () => socialMediaDigest(this.bot, this.chatbotService));

    createSchedule(`0 17 * * *`, async () => hotelPriceCheck(this.bot, this.chatbotService));

    createSchedule(`15 11 * * *`, async () => gameReleaseCheck(this.bot));

    createSchedule(`20 11 * * 0`, async () => gameReleaseDigest(this.bot, this.chatbotService));

    createSchedule(`30 11 * * *`, async () => gamePriceCheck(this.bot, this.chatbotService));

    createSchedule(`30 23 * * *`, async () => secretaryDailyDigest(this.bot, this.secretaryMessageService, this.chatbotService));

    createSchedule(`13 11 * * 1,2,3`, async () => secretaryCheckIn(this.bot, this.secretaryMessageService));

    createSchedule(`10,40 7-22 * * *`, async () => rainRadarAlert(this.bot));

    createSchedule(`5 * * * *`, async () => flightTrafficCheck(this.bot));
  }
}
