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
  const { showId, showName, lastEpisodeId } = subscription;
  try {
    const { episodes } = await getShowEpisodes(showId, EPISODES_LIMIT, MARKET, accessToken);
    const newEpisodes = getNewEpisodes(episodes, lastEpisodeId);
    if (newEpisodes.length === 0) {
      return;
    }

    await sendMarkdownMessage(bot, chatId, formatPodcastUpdateMessage([{ showName, episodes: newEpisodes }]));
    await updateSubscription(showId, chatId, { lastEpisodeId: newEpisodes[0].id, lastEpisodeReleaseDate: newEpisodes[0].release_date });
  } catch (err) {
    logger.warn(`Failed to update show ${showName} for chat ${chatId}: ${getErrorMessage(err)}`);
  }
}

function getNewEpisodes(episodes: SpotifyEpisode[], lastEpisodeId: string | null): SpotifyEpisode[] {
  if (!lastEpisodeId) {
    return episodes;
  }

  const newEpisodes: SpotifyEpisode[] = [];
  for (const episode of episodes) {
    if (episode.id === lastEpisodeId) {
      break;
    }
    newEpisodes.push(episode);
  }
  return newEpisodes;
}
