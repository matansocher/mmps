import { EventEmitter } from 'node:events';
import https from 'node:https';
import { fetchLatestPosts } from './api';

vi.mock('node:https', () => ({ default: { get: vi.fn() } }));

// Synthetic responses based on the fields the parser reads, not captured from X or Nitter.
function tweetEntry(id: string, legacy: Record<string, unknown> = {}, tweet: Record<string, unknown> = {}) {
  const result = {
    __typename: 'Tweet',
    core: { user_results: { result: { legacy: { screen_name: 'acme' } } } },
    views: { count: '1200' },
    legacy: { id_str: id, full_text: `tweet ${id}`, created_at: 'Wed Jan 01 10:00:00 +0000 2025', favorite_count: 5, retweet_count: 2, reply_count: 1, ...legacy },
    ...tweet,
  };
  return { content: { entryType: 'TimelineTimelineItem', itemContent: { tweet_results: { result } } } };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

function mockGraphql(timeline: () => Response) {
  const fetchMock = vi.fn(async (input: string | URL) => {
    const url = String(input);
    if (url.includes('guest/activate')) return jsonResponse({ guest_token: 'guest' });
    if (url.includes('UserByScreenName')) return jsonResponse({ data: { user: { result: { rest_id: '1', legacy: { name: 'Acme Inc' } } } } });
    return timeline();
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function timelineResponse(entries: unknown[]): Response {
  return jsonResponse({ data: { user: { result: { timeline_v2: { timeline: { instructions: [{ entries }] } } } } } });
}

function mockNitter(body: string, statusCode = 200) {
  vi.mocked(https.get).mockImplementation(((_url: string, _options: unknown, onResponse: (res: unknown) => void) => {
    const res = Object.assign(new EventEmitter(), { statusCode, headers: {}, resume: vi.fn() });
    queueMicrotask(() => {
      onResponse(res);
      res.emit('data', Buffer.from(body));
      res.emit('end');
    });
    return new EventEmitter();
  }) as unknown as typeof https.get);
}

function rssItem({ title = 'hello', link = 'https://nitter.net/acme/status/101#m', description = '<p>hello &amp; welcome<br>line two</p>' } = {}): string {
  return `<item><title>${title}</title><dc:creator>@acme</dc:creator><description><![CDATA[${description}]]></description><pubDate>Wed, 01 Jan 2025 10:00:00 GMT</pubDate><link>${link}</link></item>`;
}

function rss(...items: string[]): string {
  return `<rss><channel><title>Acme Inc / @acme</title>${items.join('')}</channel></rss>`;
}

describe('fetchLatestPosts()', () => {
  beforeEach(() => {
    vi.stubEnv('X_AUTH_TOKEN', '');
    vi.stubEnv('X_CT0', '');
    vi.mocked(https.get).mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  describe('graphql', () => {
    it('should map a tweet with its metrics and photos', async () => {
      const media = [
        { type: 'photo', media_url_https: 'https://pbs.twimg.com/a.jpg' },
        { type: 'video', media_url_https: 'https://pbs.twimg.com/b.jpg' },
      ];
      mockGraphql(() => timelineResponse([tweetEntry('101', { extended_entities: { media } })]));

      expect(await fetchLatestPosts('@acme')).toEqual({
        user: { name: 'Acme Inc', username: 'acme' },
        source: 'graphql',
        tweets: [
          {
            id: '101',
            text: 'tweet 101',
            createdAt: '2025-01-01T10:00:00.000Z',
            url: 'https://x.com/acme/status/101',
            author: 'acme',
            isRetweet: false,
            isReply: false,
            metrics: { likes: 5, retweets: 2, replies: 1, views: 1200 },
            imageUrls: ['https://pbs.twimg.com/a.jpg'],
          },
        ],
      });
    });

    it('should sort by id, drop duplicates and apply the count', async () => {
      mockGraphql(() => timelineResponse([tweetEntry('99'), tweetEntry('1000'), tweetEntry('1000'), tweetEntry('101')]));

      const { tweets } = await fetchLatestPosts('acme', { count: 2 });

      expect(tweets.map(({ id }) => id)).toEqual(['1000', '101']);
    });

    it('should read long-form, visibility-limited and module tweets', async () => {
      const long = tweetEntry('1', {}, { note_tweet: { note_tweet_results: { result: { text: 'the full text' } } } });
      const { result } = tweetEntry('2').content.itemContent.tweet_results;
      const limited = { content: { entryType: 'TimelineTimelineItem', itemContent: { tweet_results: { result: { __typename: 'TweetWithVisibilityResults', tweet: result } } } } };
      const moduleEntry = { content: { entryType: 'TimelineTimelineModule', items: [{ item: tweetEntry('3').content }] } };
      mockGraphql(() => timelineResponse([long, limited, moduleEntry]));

      const { tweets } = await fetchLatestPosts('acme');

      expect(tweets.map(({ id, text }) => [id, text])).toEqual([
        ['3', 'tweet 3'],
        ['2', 'tweet 2'],
        ['1', 'the full text'],
      ]);
    });

    it('should filter out retweets and replies on request', async () => {
      mockGraphql(() => timelineResponse([tweetEntry('1'), tweetEntry('2', { full_text: 'RT @other: hi' }), tweetEntry('3', { in_reply_to_status_id_str: '9' })]));

      const { tweets } = await fetchLatestPosts('acme', { includeRetweets: false, includeReplies: false });

      expect(tweets.map(({ id }) => id)).toEqual(['1']);
    });

    it('should refresh the guest token once when rate limited', async () => {
      let calls = 0;
      const fetchMock = mockGraphql(() => (calls++ === 0 ? jsonResponse({}, 429) : timelineResponse([tweetEntry('1')])));

      const { source } = await fetchLatestPosts('acme', { source: 'graphql' });

      expect(source).toEqual('graphql');
      expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('UserTweets'))).toHaveLength(2);
    });

    test.each([
      { name: 'the timeline moved', response: () => jsonResponse({ data: { user: { result: {} } } }), message: 'GraphQL returned no tweets' },
      { name: 'tweets lost their id field', response: () => timelineResponse([tweetEntry(undefined as unknown as string)]), message: 'parsed tweets have no ids' },
    ])('should throw instead of returning no posts when $name', async ({ response, message }) => {
      mockGraphql(response);

      await expect(fetchLatestPosts('acme', { source: 'graphql' })).rejects.toThrow(message);
    });
  });

  describe('nitter', () => {
    it('should be used when graphql fails and map the RSS items', async () => {
      mockGraphql(() => jsonResponse({}, 500));
      mockNitter(rss(rssItem(), rssItem({ title: 'RT by @acme: hi', link: 'https://nitter.net/acme/status/102#m' })));

      const { user, source, tweets } = await fetchLatestPosts('acme');

      expect(user).toEqual({ name: 'Acme Inc', username: 'acme' });
      expect(source).toEqual('nitter (nitter.net)');
      expect(tweets.map(({ id, isRetweet }) => [id, isRetweet])).toEqual([
        ['102', true],
        ['101', false],
      ]);
      expect(tweets[1]).toEqual({
        id: '101',
        text: 'hello & welcome\nline two',
        createdAt: '2025-01-01T10:00:00.000Z',
        url: 'https://x.com/acme/status/101',
        author: 'acme',
        isRetweet: false,
        isReply: false,
        metrics: null,
        imageUrls: [],
      });
    });

    test.each([
      { name: 'the feed is empty', body: rss(), status: 200, message: 'no items in feed' },
      { name: 'every instance is down', body: '', status: 503, message: 'HTTP 503' },
      { name: 'status links changed format', body: rss(rssItem({ link: 'https://nitter.net/acme/p/abc' })), status: 200, message: 'parsed tweets have no ids' },
    ])('should throw when $name', async ({ body, status, message }) => {
      mockNitter(body, status);

      await expect(fetchLatestPosts('acme', { source: 'nitter' })).rejects.toThrow(message);
    });
  });
});
