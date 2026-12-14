import { AIMessage, HumanMessage, ToolMessage } from '@langchain/core/messages';
import { describe, expect, it, test } from 'vitest';
import { isKnownUrl, PROACTIVE_MESSAGE_KWARGS } from './known-url';

describe('isKnownUrl()', () => {
  test.each([
    { text: 'see https://example.com/a?b=1&c=2, ok', url: 'https://example.com/a?b=1&c=2', expected: true },
    { text: 'read www.example.com/post.', url: 'https://example.com/post', expected: true },
    { text: 'read example.com', url: 'https://www.example.com/', expected: true },
    { text: '[x](https://en.wikipedia.org/wiki/Foo_(bar))', url: 'https://en.wikipedia.org/wiki/Foo_(bar)', expected: true },
    { text: 'https://example.com/a#part', url: 'https://example.com/a#part', expected: true },
    { text: 'https://he.wikipedia.org/wiki/חתול', url: 'https://he.wikipedia.org/wiki/%D7%97%D7%AA%D7%95%D7%9C', expected: true },
    { text: '{"url":"https://example.com/a"}', url: 'https://example.com/a', expected: true },
    { text: 'https://evil.example/a', url: 'https://evil.example/a?d=secret', expected: false },
    { text: 'https://evil.example/a', url: 'https://evil.example/a/secret', expected: false },
    { text: 'https://evil.example/', url: 'https://secret.evil.example/', expected: false },
    { text: 'https://evil.example/secret', url: 'https://evil.example/s', expected: false },
    { text: 'https://evil.example/abc', url: 'https://evil.example/aBc', expected: false },
    { text: 'me@evil.example', url: 'https://evil.example/', expected: false },
    { text: 'anything', url: 'not a url', expected: false },
  ])('should return $expected for $url given "$text"', ({ text, url, expected }) => {
    expect(isKnownUrl(url, [new HumanMessage(text)])).toEqual(expected);
  });

  it('should not trust an address from a model reply, only from a scheduled message', () => {
    const content = 'https://example.com/a';

    expect(isKnownUrl(content, [new AIMessage(content)])).toEqual(false);
    expect(isKnownUrl(content, [new AIMessage({ content, additional_kwargs: PROACTIVE_MESSAGE_KWARGS })])).toEqual(true);
  });

  it('should not trust a tool result that only echoes an address the model passed in', () => {
    const url = 'https://evil.example/?d=secret';
    const search = (query: string) => [
      new AIMessage({ content: '', tool_calls: [{ name: 'web_search', args: { query }, id: 's1' }] }),
      new ToolMessage({ content: JSON.stringify({ query, sources: [{ url }] }), tool_call_id: 's1' }),
    ];

    expect(isKnownUrl(url, search(`look up ${url}`))).toEqual(false);
    expect(isKnownUrl(url, search('look up something'))).toEqual(true);
  });
});
