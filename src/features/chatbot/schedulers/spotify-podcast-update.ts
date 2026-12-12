import type { Bot } from 'grammy';
import { getErrorMessage, Logger } from '@core/utils';
import { getShowEpisodes, getSpotifyAccessToken } from '@services/spotify';
import type { SpotifyEpisode } from '@services/spotify';
import { getSubscriptionsGroupedByChatId, updateSubscription } from '@shared/spotify-follower';
import type { Subscription } from '@shared/spotify-follower';
import { formatPodcastUpdateMessage, sendMarkdownMessage } from './utils';

const logger = new Logger('chatbot:scheduler:spotify-podcast-update');

const MARKET = 'IL';
const EPISODES_LIMIT = 20;

export async function spotifyPodcastUpdate(bot: Bot): Promise<void> {
  const subscriptionsByChatId = await getSubscriptionsGroupedByChatId();

  if (subscriptionsByChatId.size === 0) {
    return;
  }

  const accessToken = await getSpotifyAccessToken();

  for (const [chatId, subscriptions] of subscriptionsByChatId) {
    for (const subscription of subscriptions) {
      await processSubscription(bot, chatId, subscription, accessToken);
    }
  }
}

// Each show is sent and recorded on its own, and only recorded once delivered: a failed send is
// retried on the next run, without repeating the shows that did get through.
async function processSubscription(bot: Bot, chatId: number, subscription: Subscription, accessToken: string): Promise<void> {
  const { showId, showName } = subscription;
  try {
    const { episodes } = await getShowEpisodes(showId, EPISODES_LIMIT, MARKET, accessToken);
    const newEpisodes = getNewEpisodes(episodes, subscription);
    if (newEpisodes.length === 0) {
      return;
    }

    await sendMarkdownMessage(bot, chatId, formatPodcastUpdateMessage([{ showName, episodes: newEpisodes }]));
    await updateSubscription(showId, chatId, { lastEpisodeId: newEpisodes[0].id, lastEpisodeReleaseDate: newEpisodes[0].release_date });
  } catch (err) {
    logger.warn(`Failed to update show ${showName} for chat ${chatId}: ${getErrorMessage(err)}`);
  }
}

// Episodes come newest first, so everything above the last announced one is new.
function getNewEpisodes(episodes: SpotifyEpisode[], { lastEpisodeId, lastEpisodeReleaseDate }: Subscription): SpotifyEpisode[] {
  if (!lastEpisodeId) {
    return episodes;
  }

  const lastSeenIndex = episodes.findIndex(({ id }) => id === lastEpisodeId);
  if (lastSeenIndex !== -1) {
    return episodes.slice(0, lastSeenIndex);
  }

  // The last announced episode was removed, re-uploaded under a new id, or pushed off the page.
  // Only later release dates count as new, so a re-upload is not announced a second time.
  if (lastEpisodeReleaseDate) {
    return episodes.filter(({ release_date }) => release_date > lastEpisodeReleaseDate);
  }
  return episodes.slice(0, 1);
}
