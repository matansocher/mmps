import type { UpdateResult } from 'mongodb';
import { getShow, getShowEpisodes, getSpotifyAccessToken } from '@services/spotify';
import type { SpotifyEpisode, SpotifyShow } from '@services/spotify';
import { createSubscription, getActiveSubscriptionsByChatId, getSubscription, removeSubscription } from '@shared/spotify-follower';
import type { Subscription } from '@shared/spotify-follower';
import { handleSubscribe } from './handle-subscribe';
import { handleUnsubscribe } from './handle-unsubscribe';

vi.mock('@services/spotify', () => ({ getShow: vi.fn(), getShowEpisodes: vi.fn(), getSpotifyAccessToken: vi.fn() }));
vi.mock('@shared/spotify-follower', () => ({ createSubscription: vi.fn(), getActiveSubscriptionsByChatId: vi.fn(), getSubscription: vi.fn(), removeSubscription: vi.fn() }));

const CHAT_ID = 123;
const SHOW = { id: 'show-1', name: 'Show One', publisher: 'Publisher' } as SpotifyShow;
const EPISODE = { id: 'ep-9', name: 'Episode 9', release_date: '2026-08-09' } as SpotifyEpisode;

describe('podcast subscription handlers', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getSubscription).mockResolvedValue(null);
    vi.mocked(getSpotifyAccessToken).mockResolvedValue('token');
    vi.mocked(getShow).mockResolvedValue(SHOW);
    vi.mocked(getShowEpisodes).mockResolvedValue({ showId: 'show-1', episodes: [EPISODE], total: 1 });
    vi.mocked(removeSubscription).mockResolvedValue({ modifiedCount: 1 } as UpdateResult);
  });

  describe('handleSubscribe()', () => {
    it('should seed the latest episode so the back catalogue is not announced', async () => {
      await handleSubscribe(CHAT_ID, 'show-1');

      expect(createSubscription).toHaveBeenCalledWith({ showId: 'show-1', showName: 'Show One', chatId: CHAT_ID, lastEpisodeId: 'ep-9', lastEpisodeReleaseDate: '2026-08-09' });
    });

    it('should follow a show that has no episodes yet', async () => {
      vi.mocked(getShowEpisodes).mockResolvedValue({ showId: 'show-1', episodes: [], total: 0 });

      expect(JSON.parse(await handleSubscribe(CHAT_ID, 'show-1')).success).toEqual(true);
      expect(vi.mocked(createSubscription).mock.calls[0][0]).toMatchObject({ lastEpisodeId: null, lastEpisodeReleaseDate: null });
    });

    test.each([
      { case: 'the show is already followed', setup: () => vi.mocked(getSubscription).mockResolvedValue({ showId: 'show-1', showName: 'Show One' } as Subscription) },
      { case: 'the latest episode cannot be read', setup: () => vi.mocked(getShowEpisodes).mockRejectedValue(new Error('503')) },
    ])('should not create a subscription when $case', async ({ setup }) => {
      setup();

      expect(JSON.parse(await handleSubscribe(CHAT_ID, 'show-1')).success).toEqual(false);
      expect(createSubscription).not.toHaveBeenCalled();
    });
  });

  describe('handleUnsubscribe()', () => {
    beforeEach(() => {
      vi.mocked(getActiveSubscriptionsByChatId).mockResolvedValue([{ showId: 'show-2', showName: 'Another' } as Subscription, { showId: 'show-1', showName: 'Show One' } as Subscription]);
    });

    test.each([
      { identifier: 'show one', success: true, removed: [['show-1', CHAT_ID]] },
      { identifier: 'unknown', success: false, removed: [] },
    ])('should return success=$success when looking for "$identifier" by name', async ({ identifier, success, removed }) => {
      expect(JSON.parse(await handleUnsubscribe(CHAT_ID, identifier)).success).toEqual(success);
      expect(vi.mocked(removeSubscription).mock.calls).toEqual(removed);
    });

    it('should prefer an exact show id over a name match', async () => {
      vi.mocked(getSubscription).mockResolvedValue({ showId: 'show-2', showName: 'Another' } as Subscription);

      await handleUnsubscribe(CHAT_ID, 'show-2');

      expect(vi.mocked(removeSubscription).mock.calls).toEqual([['show-2', CHAT_ID]]);
    });
  });
});
