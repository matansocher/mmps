import { parseRSSFeed } from './parse-rss';

const ENTRY = `<entry><yt:videoId>abc123</yt:videoId><title>Tips &amp; tricks &#39;25</title><author><name>Acme</name></author><published>2025-01-01T10:00:00+00:00</published></entry>`;

describe('parseRSSFeed()', () => {
  it('should map the feed entries', () => {
    expect(parseRSSFeed(`<?xml version="1.0"?><feed xmlns:yt="x"><title>Acme</title>${ENTRY}</feed>`)).toEqual([
      { id: 'abc123', url: 'https://www.youtube.com/watch?v=abc123', title: "Tips & tricks '25", publishedAt: '2025-01-01T10:00:00+00:00', author: 'Acme' },
    ]);
  });

  it('should return no videos for a channel without any', () => {
    expect(parseRSSFeed('<feed><title>Acme</title></feed>')).toEqual([]);
  });

  test.each([
    { name: 'the response is not a feed', xml: '<html><body>Before you continue</body></html>', message: 'unexpected response' },
    { name: 'the entries have no video id', xml: '<feed><entry><id>abc123</id></entry></feed>', message: 'could not be parsed' },
  ])('should throw when $name', ({ xml, message }) => {
    expect(() => parseRSSFeed(xml)).toThrow(message);
  });
});
