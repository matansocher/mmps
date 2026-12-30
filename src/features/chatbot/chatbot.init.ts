import type { Express } from 'express';
import { env } from 'node:process';
import { MY_USER_ID } from '@core/config';
import { createMongoConnection } from '@core/mongo';
import { ensureJobIndexes, JOBS_DB_NAME } from '@core/queue';
import type { JobWorker } from '@core/queue';
import { getErrorMessage, Logger } from '@core/utils';
import { initOctokit } from '@services/github/utils';
import { warmLightRailTimetable } from '@services/light-rail';
import { provideTelegramBot } from '@services/telegram';
import type { WhatsAppDigestMessage } from '@services/whatsapp';
import { ensureUsageIndexes, loadModelPrices, USAGE_DB_NAME } from '@shared/ai';
import { DB_NAME as COACH_DB_NAME } from '@shared/coach';
import { ensureFlightTrafficIndexes } from '@shared/flight-traffic';
import { ensureMemoryIndexes } from '@shared/memories';
import { ensureReminderIndexes } from '@shared/reminders';
import { ensureDigestDeliveryIndexes, ensurePendingPostIndexes } from '@shared/social-follower';
import { ensureTransferTrackerIndexes } from '@shared/transfer-tracker';
import { DB_NAME as WOLT_DB_NAME } from '@shared/wolt';
import { DB_NAME as WORLDLY_DB_NAME } from '@shared/worldly';
import { createChatbotCheckpointer } from './agent';
import { ChatbotSchedulerService } from './chatbot-scheduler.service';
import { BOT_CONFIG } from './chatbot.config';
import { ChatbotController } from './chatbot.controller';
import { ChatbotService } from './chatbot.service';
import { ensureCleanupProposalIndexes, ensureSpamCheckIndexes } from './email-cleanup';
import { ensureEmailDigestIndexes } from './email-digest';
import { ensureEmailEventIndexes } from './email-events';
import { FileSummaryService } from './file-summary';
import { createChatbotJobWorker } from './jobs';
import { ensureBotReplyIndexes } from './reaction-controls';
import { ensureSavedPromptsIndexes } from './reply-actions';
import { ensureSecretaryMessageIndexes, SecretaryActionService, SecretaryMessageService } from './secretary';
import { registerWrappedRoutes } from './wrapped';

const logger = new Logger('chatbot:init');

let stopCollector: (() => Promise<void>) | undefined;
let jobWorker: JobWorker | undefined;

export async function stopWhatsAppCollector(): Promise<void> {
  await stopCollector?.();
}

export async function stopChatbotJobs(): Promise<void> {
  await jobWorker?.stop();
}

export async function initChatbot(app: Express): Promise<void> {
  const mongoDbNames = [COACH_DB_NAME, WOLT_DB_NAME, WORLDLY_DB_NAME, USAGE_DB_NAME, JOBS_DB_NAME];
  await Promise.all([...mongoDbNames.map(async (mongoDbName) => createMongoConnection(mongoDbName))]);

  await ensureUsageIndexes();
  await ensureReminderIndexes();
  await ensureMemoryIndexes();
  await ensureSecretaryMessageIndexes();
  await ensureEmailEventIndexes();
  await ensureCleanupProposalIndexes();
  await ensureSpamCheckIndexes();
  await ensureEmailDigestIndexes();
  await ensureTransferTrackerIndexes();
  await ensurePendingPostIndexes();
  await ensureDigestDeliveryIndexes();
  await ensureFlightTrafficIndexes();
  await ensureBotReplyIndexes();
  await ensureJobIndexes();
  await ensureSavedPromptsIndexes();
  await loadModelPrices().catch((err) => logger.error(`Failed to load model prices, using the defaults: ${getErrorMessage(err)}`));

  registerWrappedRoutes(app);

  // Build the checkpointer BEFORE provideTelegramBot(), which calls bot.start().
  // grammY locks the bot against new listeners once polling begins, so any `await`
  // between starting the bot and registering handlers lets polling win the race and
  // makes controller.init()'s bot.command/bot.on calls throw. Keep this await above.
  const checkpointer = await createChatbotCheckpointer();

  const bot = provideTelegramBot(BOT_CONFIG);

  // Guardrail alerts go to the owner out of band, so injected content can't make the model hide them.
  const chatbotService = new ChatbotService(checkpointer, (text) => bot.api.sendMessage(MY_USER_ID, text));
  const secretaryMessageService = new SecretaryMessageService();
  const secretaryActionService = new SecretaryActionService();
  const fileSummaryService = new FileSummaryService();
  const chatbotController = new ChatbotController(chatbotService, bot, secretaryMessageService, secretaryActionService, fileSummaryService);
  const chatbotScheduler = new ChatbotSchedulerService(chatbotService, bot, secretaryMessageService);

  chatbotController.init();
  chatbotScheduler.init();

  jobWorker = createChatbotJobWorker(bot, chatbotService, (turn) => chatbotController.retryTurn(turn));
  jobWorker.start();

  initOctokit();
  warmLightRailTimetable();

  if (env.WHATSAPP_DIGEST_ENABLED === 'true') {
    const { ensureIdeaIndexes, ensureWhatsAppDigestIndexes, handleTranscriptionCommand, storeWhatsAppMessage, transcribeVoiceNote } = await import('./whatsapp');
    const { ensurePersonFactIndexes, ensureWhatsAppDraftIndexes, ensureWhatsAppFollowUpIndexes, ensureWhatsAppNudgeIndexes, saveWhatsAppContacts } = await import('@shared/whatsapp-outbox');
    const { startLinkedCollector } = await import('@services/whatsapp/linked-collector');
    await Promise.all([ensureWhatsAppDigestIndexes(), ensureWhatsAppDraftIndexes(), ensureWhatsAppFollowUpIndexes(), ensureWhatsAppNudgeIndexes(), ensurePersonFactIndexes(), ensureIdeaIndexes()]);
    const logger = new Logger('chatbot:whatsapp');
    const notifyOwner = async (text: string) => {
      await bot.api.sendMessage(MY_USER_ID, text);
    };
    const storeMessage = async (message: WhatsAppDigestMessage) => {
      await storeWhatsAppMessage(message);
      // Not awaited, so a failure here never makes the collector store the message again. The chat's confirmation is queued and retried.
      void handleTranscriptionCommand(message, notifyOwner).catch(() => logger.error('Could not handle a WhatsApp transcription command.'));
    };
    stopCollector = startLinkedCollector(storeMessage, saveWhatsAppContacts, transcribeVoiceNote, notifyOwner);
    logger.log('Personal WhatsApp digest enabled; checking for a linked session.');
  }
}
