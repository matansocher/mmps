import type { Bot } from 'grammy';
import cron from 'node-cron';
import { DEFAULT_TIMEZONE } from '@core/config';
import { getDateString, getErrorMessage } from '@core/utils';
import { notify } from '@services/notifier';
import { BLOCKED_ERROR, sendShortenedMessage, TELEGRAM_MAX_MESSAGE_LENGTH } from '@services/telegram';
import { getActiveSubscriptions, getUserDetails, updateSubscription } from '@shared/coach';
import { ANALYTIC_EVENT_NAMES, BOT_CONFIG } from './coach.config';
import { CoachService } from './coach.service';

// Cuts between matches, because cutting inside an HTML tag makes Telegram reject the whole message.
function truncateToFullLines(text: string): string {
  return text.length <= TELEGRAM_MAX_MESSAGE_LENGTH ? text : text.slice(0, text.lastIndexOf('\n', TELEGRAM_MAX_MESSAGE_LENGTH));
}

export class CoachBotSchedulerService {
  constructor(
    private readonly coachService: CoachService,
    private readonly bot: Bot,
  ) {}

  init(): void {
    cron.schedule(
      `59 12,23 * * *`,
      async () => {
        await this.handleIntervalFlow();
      },
      { timezone: DEFAULT_TIMEZONE },
    );

    setTimeout(() => {
      // this.handleIntervalFlow(); // for testing purposes
    }, 8000);
  }

  private async handleIntervalFlow(): Promise<void> {
    try {
      const subscriptions = await getActiveSubscriptions();
      if (!subscriptions?.length) {
        return;
      }

      const relevantSubscriptions = subscriptions.filter((sub) => !!sub.chatId);
      if (!relevantSubscriptions.length) {
        return;
      }

      // Collect every league once (each request retried inside scores365Get; leagues that keep
      // failing are simply dropped), then hand each user only the leagues and teams they follow. A league
      // that failed to load is silently absent, so users still get the rest of their leagues.
      const summaryDetails = await this.coachService.getMatchesSummary(getDateString());
      if (!summaryDetails?.length) {
        return;
      }

      for (const subscription of relevantSubscriptions) {
        const { chatId, hideResults = false } = subscription;
        try {
          const responseText = this.coachService.buildSummaryMessageFromDetails(summaryDetails, subscription, hideResults);
          if (!responseText) {
            continue;
          }
          const replyText = [`זה המצב הנוכחי של משחקי היום:`, responseText].join('\n\n');
          await sendShortenedMessage(this.bot, chatId, truncateToFullLines(replyText), { parse_mode: hideResults ? 'HTML' : 'Markdown' });
        } catch (err) {
          const userDetails = await getUserDetails(chatId);
          if (getErrorMessage(err).includes(BLOCKED_ERROR)) {
            await updateSubscription(chatId, { isActive: false });
            notify(BOT_CONFIG, { action: ANALYTIC_EVENT_NAMES.ERROR, userDetails, error: BLOCKED_ERROR });
          } else {
            notify(BOT_CONFIG, { action: `cron - ${ANALYTIC_EVENT_NAMES.ERROR}`, userDetails, error: err });
          }
        }
      }
    } catch (err) {
      notify(BOT_CONFIG, { action: `cron - ${ANALYTIC_EVENT_NAMES.ERROR}`, error: err });
    }
  }
}
