import type { Bot } from 'grammy';
import { getErrorMessage, Logger } from '@core/utils';
import { generateOddsImage, getEventOutcomes, getMarketById, PolymarketNotFoundError } from '@services/polymarket';
import type { MarketSummary, MultiOutcomeEventSummary } from '@services/polymarket';
import { BLOCKED_ERROR, sendImageThenText, TELEGRAM_MAX_MESSAGE_LENGTH } from '@services/telegram';
import { getSubscriptionsGroupedByChatId, removeSubscription, updateSubscription } from '@shared/polymarket-follower';
import type { Subscription } from '@shared/polymarket-follower';
import type { ChatbotService } from '../chatbot.service';
import { buildPolymarketUpdateCards, formatDailyUpdateMessage, formatExpiredMarketsSection, formatMultiOutcomeUpdateMessage, sendMarkdownMessage, toOutcomeSnapshots } from './utils';
import type { ExpiredMarketInfo, MarketUpdate, MultiOutcomeUpdate } from './utils';

const logger = new Logger('chatbot:scheduler:polymarket-update');

type DigestItem =
  | { readonly type: 'market'; readonly subscription: Subscription; readonly market: MarketSummary }
  | { readonly type: 'event'; readonly subscription: Subscription; readonly event: MultiOutcomeEventSummary }
  | { readonly type: 'ended'; readonly subscription: Subscription; readonly ended: ExpiredMarketInfo };

export async function polymarketUpdate(bot: Bot, chatbotService: ChatbotService): Promise<void> {
  const subscriptionsByChatId = await getSubscriptionsGroupedByChatId();

  for (const [chatId, subscriptions] of subscriptionsByChatId) {
    try {
      await processSubscriptionsForChat(bot, chatbotService, chatId, subscriptions);
    } catch (err) {
      handleDeliveryFailure(chatId, err);
    }
  }
}

// Nothing undelivered was saved, so the next weekly run covers it. A blocked bot is the user's
// choice rather than a fault, and the follow list is kept because nothing would restore it later.
function handleDeliveryFailure(chatId: number, err: unknown): void {
  const message = getErrorMessage(err);
  if (message.includes(BLOCKED_ERROR)) {
    logger.warn(`Skipped polymarket update, chat ${chatId} blocked the bot`);
    return;
  }
  logger.error(`Failed to send polymarket update to chat ${chatId}: ${message}`);
}

async function processSubscriptionsForChat(bot: Bot, chatbotService: ChatbotService, chatId: number, subscriptions: Subscription[]): Promise<void> {
  const items: DigestItem[] = [];
  for (const subscription of subscriptions) {
    const item = await getDigestItem(subscription);
    if (item) {
      items.push(item);
    }
  }

  const cards = buildPolymarketUpdateCards(getMarketUpdates(items), getEventUpdates(items));
  for (const [index, messageItems] of splitIntoMessages(items).entries()) {
    const message = formatDigest(messageItems);
    await sendImageThenText(bot, chatId, {
      image: () => (index === 0 && cards.length ? generateOddsImage(cards, { subtitle: 'Daily update', language: 'en' }) : null),
      fileName: 'polymarket-odds.png',
      text: message,
      sendText: sendMarkdownMessage,
    });
    // Saved per message, so items that did go out are not repeated when a later message fails.
    for (const item of messageItems) {
      await saveDeliveredItem(chatId, item);
    }
    await chatbotService.recordProactiveMessage(chatId, message, 'polymarket-update');
  }
}

function getMarketUpdates(items: readonly DigestItem[]): MarketUpdate[] {
  return items.flatMap((item) => (item.type === 'market' ? [{ subscription: item.subscription, market: item.market }] : []));
}

function getEventUpdates(items: readonly DigestItem[]): MultiOutcomeUpdate[] {
  return items.flatMap((item) => (item.type === 'event' ? [{ subscription: item.subscription, event: item.event }] : []));
}

function formatDigest(items: readonly DigestItem[]): string {
  const updates = getMarketUpdates(items);
  const multiUpdates = getEventUpdates(items);
  const sections: string[] = [];
  if (updates.length > 0) {
    sections.push(formatDailyUpdateMessage(updates));
  }
  if (multiUpdates.length > 0) {
    sections.push(formatMultiOutcomeUpdateMessage(multiUpdates));
  }

  const expiredSection = formatExpiredMarketsSection(items.flatMap((item) => (item.type === 'ended' ? [item.ended] : [])));
  return sections.length > 0 ? `${sections.join('\n\n')}${expiredSection}` : `*Polymarket Update*${expiredSection}`;
}

// Longer texts are cut off at Telegram's limit, which would count items as delivered that the user never saw.
function splitIntoMessages(items: readonly DigestItem[]): DigestItem[][] {
  const messages: DigestItem[][] = [];
  for (const item of items) {
    const current = messages.at(-1);
    if (current && formatDigest([...current, item]).length <= TELEGRAM_MAX_MESSAGE_LENGTH) {
      current.push(item);
    } else {
      messages.push([item]);
    }
  }
  return messages;
}

async function getDigestItem(subscription: Subscription): Promise<DigestItem | null> {
  const isEvent = subscription.type === 'multi';
  try {
    return isEvent ? await getEventItem(subscription) : await getMarketItem(subscription);
  } catch (err) {
    if (err instanceof PolymarketNotFoundError) {
      const finalPrice = isEvent ? 'Event unavailable' : 'Market unavailable';
      return { type: 'ended', subscription, ended: { question: subscription.marketQuestion, slug: subscription.marketSlug, finalPrice } };
    }
    logger.error(`Failed to fetch ${isEvent ? 'event' : 'market'} ${subscription.marketSlug}: ${getErrorMessage(err)}`);
    return null;
  }
}

async function getMarketItem(subscription: Subscription): Promise<DigestItem> {
  const market = await getMarketById(subscription.marketId);
  if (market.closed) {
    const finalPrice = `${(market.yesPrice * 100).toFixed(1)}% Yes`;
    return { type: 'ended', subscription, ended: { question: market.question, slug: market.slug, finalPrice } };
  }
  return { type: 'market', subscription, market };
}

async function getEventItem(subscription: Subscription): Promise<DigestItem> {
  const event = await getEventOutcomes(subscription.marketSlug);
  if (event.closed || event.outcomes.length === 0) {
    const leader = event.outcomes[0];
    const finalPrice = leader ? `${leader.outcome} ${(leader.probability * 100).toFixed(1)}%` : 'Event ended';
    return { type: 'ended', subscription, ended: { question: event.title, slug: event.slug, finalPrice } };
  }
  return { type: 'event', subscription, event };
}

async function saveDeliveredItem(chatId: number, item: DigestItem): Promise<void> {
  const { marketId, marketSlug } = item.subscription;
  try {
    switch (item.type) {
      case 'market':
        await updateSubscription(marketId, chatId, { lastNotifiedPrice: item.market.yesPrice, marketQuestion: item.market.question });
        break;
      case 'event':
        await updateSubscription(marketId, chatId, { lastNotifiedOutcomes: toOutcomeSnapshots(item.event), marketQuestion: item.event.title });
        break;
      case 'ended':
        await removeSubscription(marketId, chatId);
        break;
    }
  } catch (err) {
    logger.error(`Failed to save delivered polymarket update for ${marketSlug}: ${getErrorMessage(err)}`);
  }
}
