import { fetchChannelPosts } from './api';

// Synthetic markup containing only the markers the parser looks for, not a captured t.me page.
const HEADER = '<div class="tgme_channel_info_header_title"><span dir="auto">Acme &amp; Co</span></div><span class="counter_value">25.2K</span>';

function post(id: number, inner = `<div class="tgme_widget_message_text js-message_text" dir="auto">post ${id}</div>`): string {
  return `<div class="tgme_widget_message" data-post="acme/${id}">${inner}<span class="tgme_widget_message_views">1.2K</span><time datetime="2025-01-01T10:00:00+00:00">10:00</time></div>`;
}

function mockPage(html: string, { status = 200, url = 'https://t.me/s/acme' } = {}) {
  const response = new Response(html, { status });
  Object.defineProperty(response, 'url', { value: url });
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('fetchChannelPosts()', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should map the channel and its posts, newest first', async () => {
    const photo = post(11, '<a class="tgme_widget_message_photo_wrap"></a>');
    const formatted = post(12, '<div class="tgme_widget_message_text js-message_text" dir="auto">a <b>bold</b> move<br/>&quot;quoted&quot; &#39;text&#39;</div>');
    const fetchMock = mockPage(HEADER + post(10) + photo + formatted);

    const { channel, posts } = await fetchChannelPosts('@acme');

    expect(fetchMock.mock.calls[0][0]).toEqual('https://t.me/s/acme');
    expect(channel).toEqual({ handle: 'acme', title: 'Acme & Co', subscribers: '25.2K' });
    expect(posts.map(({ id, text, hasPhoto }) => ({ id, text, hasPhoto }))).toEqual([
      { id: 12, text: 'a bold move\n"quoted" \'text\'', hasPhoto: false },
      { id: 11, text: null, hasPhoto: true },
      { id: 10, text: 'post 10', hasPhoto: false },
    ]);
    expect(posts[2]).toEqual({ id: 10, url: 'https://t.me/acme/10', text: 'post 10', publishedAt: '2025-01-01T10:00:00+00:00', views: '1.2K', hasPhoto: false, hasVideo: false });
  });

  it('should drop repeated posts and keep only the newest up to the count', async () => {
    mockPage(HEADER + post(1) + post(2) + post(2) + post(3));

    const { posts } = await fetchChannelPosts('acme', 2);

    expect(posts.map(({ id }) => id)).toEqual([3, 2]);
  });

  it('should return no posts for a channel that has none', async () => {
    mockPage(HEADER);

    expect((await fetchChannelPosts('acme')).posts).toEqual([]);
  });

  test.each([
    { name: 'the page is not a channel page', html: '<html><body>Please try again later</body></html>' },
    { name: 'messages are there but post ids are not', html: HEADER + post(1).replace('data-post', 'data-message') },
  ])('should throw instead of returning no posts when $name', async ({ html }) => {
    mockPage(html);

    await expect(fetchChannelPosts('acme')).rejects.toThrow('its markup may have changed');
  });

  it('should throw when the channel has no web preview', async () => {
    mockPage('', { url: 'https://t.me/acme' });

    await expect(fetchChannelPosts('acme')).rejects.toThrow('not a public channel');
  });

  it('should throw on HTTP errors', async () => {
    mockPage('', { status: 429 });

    await expect(fetchChannelPosts('acme')).rejects.toThrow('HTTP 429');
  });
});
