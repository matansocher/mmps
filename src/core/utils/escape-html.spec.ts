import { escapeHtml } from './escape-html';

describe('escapeHtml()', () => {
  test.each([
    { text: 'Arsenal 2-1 Chelsea', expected: 'Arsenal 2-1 Chelsea' },
    { text: 'Brighton & Hove <b>', expected: 'Brighton &amp; Hove &lt;b&gt;' },
  ])('should return $expected for $text', ({ text, expected }) => {
    expect(escapeHtml(text)).toEqual(expected);
  });
});
