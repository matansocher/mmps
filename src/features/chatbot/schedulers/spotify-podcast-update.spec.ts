import type { Bot } from 'grammy';
import { getShowEpisodes, getSpotifyAccessToken } from '@services/spotify';
import type { SpotifyEpisode } from '@services/spotify';
import { getSubscriptionsGroupedByChatId, updateSubscription } from '@shared/spotify-follower';
import type { Subscription } from '@shared/spotify-follower';
import { spotifyPodcastUpdate } from './spotify-podcast-update';

vi.mock('@services/spotify', () => ({ getShowEpisodes: vi.fn(), getSpotifyAccessToken: vi.fn() }));
vi.mock('@shared/spotify-follower', () => ({ getSubscriptionsGroupedByChatId: vi.fn(), updateSubscription: vi.fn() }));

const CHAT_ID = 123;

function createSubscription(overrides: Partial<Subscription> = {}): Subscription {
  return {
    showId: 'show-1',
    showName: 'Show One',
    chatId: CHAT_ID,
    lastEpisodeId: 'ep-1',
    lastEpisodeReleaseDate: '2026-08-01',
    isActive: true,
    createdAt: new Date('2026-08-01T00:00:00.000Z'),
    updatedAt: new Date('2026-08-01T00:00:00.000Z'),
    ...overrides,
  };
}

// Spotify returns episodes newest first.
function createEpisodes(...numbers: number[]): SpotifyEpisode[] {
  return numbers.map((number) => ({
    id: `ep-${number}`,
    name: `Episode ${number}`,
    description: '',
    release_date: `2026-08-0${number}`,
    duration_ms: 1000,
    external_urls: { spotify: `https://open.spotify.com/episode/ep-${number}` },
  }));
}

describe('spotifyPodcastUpdate()', () => {
  const sendMessage = vi.fn();
  const bot = { api: { sendMessage } } as unknown as Bot;

  function mockEpisodes(byShow: Record<string, SpotifyEpisode[] | Error>): void {
    vi.mocked(getShowEpisodes).mockImplementation(async (showId) => {
      const result = byShow[showId];
      if (result instanceof Error) {
        throw result;
      }
      return { showId, episodes: result, total: result.length };
    });
  }

  beforeEach(() => {
    vi.resetAllMocks();
    sendMessage.mockResolvedValue({ message_id: 1 });
    vi.mocked(getSpotifyAccessToken).mockResolvedValue('token');
    vi.mocked(getSubscriptionsGroupedByChatId).mockResolvedValue(new Map([[CHAT_ID, [createSubscription()]]]));
  });

  it('should not request a token when nobody follows a podcast', async () => {
    vi.mocked(getSubscriptionsGroupedByChatId).mockResolvedValue(new Map());

    await spotifyPodcastUpdate(bot);

    expect(getSpotifyAccessToken).not.toHaveBeenCalled();
  });

  it('should announce only episodes newer than the last one seen and remember the newest', async () => {
    vi.mocked(getSubscriptionsGroupedByChatId).mockResolvedValue(new Map([[CHAT_ID, [createSubscription({ lastEpisodeId: 'ep-2' })]]]));
    mockEpisodes({ 'show-1': createEpisodes(4, 3, 2, 1) });

    await spotifyPodcastUpdate(bot);

    const message: string = sendMessage.mock.calls[0][1];
    expect([1, 2, 3, 4].filter((number) => message.includes(`Episode ${number}`))).toEqual([3, 4]);
    expect(updateSubscription).toHaveBeenCalledWith('show-1', CHAT_ID, { lastEpisodeId: 'ep-4', lastEpisodeReleaseDate: '2026-08-04' });
  });

  test.each([
    { case: 'the newest episode was already announced', episodes: createEpisodes(1) },
    { case: 'the show has no episodes', episodes: [] },
  ])('should stay silent when $case', async ({ episodes }) => {
    mockEpisodes({ 'show-1': episodes });

    await spotifyPodcastUpdate(bot);

    expect(sendMessage).not.toHaveBeenCalled();
    expect(updateSubscription).not.toHaveBeenCalled();
  });

  it('should announce the first episode of a show that had none when it was followed', async () => {
    vi.mocked(getSubscriptionsGroupedByChatId).mockResolvedValue(new Map([[CHAT_ID, [createSubscription({ lastEpisodeId: null, lastEpisodeReleaseDate: null })]]]));
    mockEpisodes({ 'show-1': createEpisodes(1) });

    await spotifyPodcastUpdate(bot);

    expect(sendMessage.mock.calls[0][1]).toContain('Episode 1');
  });

  it('should still announce other shows when one fails, without moving the failed one', async () => {
    vi.mocked(getSubscriptionsGroupedByChatId).mockResolvedValue(new Map([[CHAT_ID, [createSubscription({ showId: 'broken' }), createSubscription({ showId: 'show-2', showName: 'Show Two' })]]]));
    mockEpisodes({ broken: new Error('503'), 'show-2': createEpisodes(2, 1) });

    await spotifyPodcastUpdate(bot);

    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage.mock.calls[0][1]).toContain('Show Two');
    expect(vi.mocked(updateSubscription).mock.calls.map(([showId]) => showId)).toEqual(['show-2']);
  });

  it('should send each chat only the shows it follows', async () => {
    vi.mocked(getSubscriptionsGroupedByChatId).mockResolvedValue(
      new Map([
        [1, [createSubscription({ chatId: 1 })]],
        [2, [createSubscription({ chatId: 2, showId: 'show-2', showName: 'Show Two' })]],
      ]),
    );
    mockEpisodes({ 'show-1': createEpisodes(2, 1), 'show-2': createEpisodes(3, 1) });

    await spotifyPodcastUpdate(bot);

    expect(sendMessage.mock.calls.map(([chatId, message]) => [chatId, message.includes('Show One'), message.includes('Show Two')])).toEqual([
      [1, true, false],
      [2, false, true],
    ]);
  });

  it('should resend without Markdown characters when Telegram rejects the formatted message', async () => {
    mockEpisodes({ 'show-1': createEpisodes(2, 1) });
    sendMessage.mockRejectedValueOnce(new Error("can't parse entities"));

    await spotifyPodcastUpdate(bot);

    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(sendMessage.mock.calls[1][1]).not.toMatch(/[*_`[\]]/);
    expect(sendMessage.mock.calls[1][2]).toEqual({});
  });

  it('should contain a chat that cannot be reached, without an unhandled rejection, and still update the next one', async () => {
    vi.mocked(getSubscriptionsGroupedByChatId).mockResolvedValue(
      new Map([
        [1, [createSubscription({ chatId: 1 })]],
        [2, [createSubscription({ chatId: 2 })]],
      ]),
    );
    mockEpisodes({ 'show-1': createEpisodes(2, 1) });
    sendMessage.mockImplementation(async (chatId: number) => {
      if (chatId === 1) {
        throw new Error('telegram down');
      }
      return { message_id: 1 };
    });
    const onUnhandled = vi.fn();
    process.on('unhandledRejection', onUnhandled);
    try {
      await spotifyPodcastUpdate(bot);
      await new Promise((resolve) => setImmediate(resolve));
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }

    expect(onUnhandled).not.toHaveBeenCalled();
    expect(sendMessage.mock.calls.map(([chatId]) => chatId)).toEqual([1, 1, 2]);
  });

  it('should move the marker only of shows that were delivered, so an undelivered one is retried alone', async () => {
    const shows = ['show-1', 'show-2', 'show-3'].map((showId) => createSubscription({ showId, showName: showId }));
    vi.mocked(getSubscriptionsGroupedByChatId).mockResolvedValue(new Map([[CHAT_ID, shows]]));
    mockEpisodes({ 'show-1': createEpisodes(2, 1), 'show-2': createEpisodes(2, 1), 'show-3': createEpisodes(2, 1) });
    sendMessage.mockImplementation(async (_chatId: number, message: string) => {
      if (message.includes('show-2')) {
        throw new Error('telegram down');
      }
      return { message_id: 1 };
    });

    await spotifyPodcastUpdate(bot);

    expect(vi.mocked(updateSubscription).mock.calls.map(([showId]) => showId)).toEqual(['show-1', 'show-3']);
  });

  test.each([
    { case: 'only later releases when it was deleted', lastEpisodeReleaseDate: '2026-08-03', episodes: createEpisodes(5, 4, 2, 1), announced: [4, 5] },
    { case: 'nothing when it was re-uploaded under a new id on the same date', lastEpisodeReleaseDate: '2026-08-03', episodes: createEpisodes(3, 2, 1), announced: [] },
    { case: 'the whole page when every fetched episode is later', lastEpisodeReleaseDate: '2026-08-01', episodes: createEpisodes(4, 3, 2), announced: [2, 3, 4] },
    { case: 'only the newest when no release date was stored', lastEpisodeReleaseDate: null, episodes: createEpisodes(3, 2, 1), announced: [3] },
  ])('should announce $case, if the last seen episode is missing', async ({ lastEpisodeReleaseDate, episodes, announced }) => {
    vi.mocked(getSubscriptionsGroupedByChatId).mockResolvedValue(new Map([[CHAT_ID, [createSubscription({ lastEpisodeId: 'missing', lastEpisodeReleaseDate })]]]));
    mockEpisodes({ 'show-1': episodes });

    await spotifyPodcastUpdate(bot);

    const message: string = sendMessage.mock.calls[0]?.[1] ?? '';
    expect([1, 2, 3, 4, 5].filter((number) => message.includes(`Episode ${number}`))).toEqual(announced);
  });
});
