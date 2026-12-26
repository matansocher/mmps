import { getResponse } from '@services/openai';
import { isJustThanks, pickFriendlyReaction } from './friendly-reaction';

vi.mock('@services/openai', () => ({ getResponse: vi.fn() }));

describe('isJustThanks()', () => {
  test.each([
    { text: 'Thanks!', expected: true },
    { text: 'thank you so much 🙏❤️', expected: true },
    { text: 'תודה רבה!!', expected: true },
    { text: 'מעולה, תודה', expected: true },
    { text: 'thanks, now cancel it', expected: false },
    { text: 'תודה, ומה עם מחר?', expected: false },
    { text: 'yes', expected: false },
    { text: '👍', expected: false },
    { text: '', expected: false },
  ])('should return $expected for "$text"', ({ text, expected }) => {
    expect(isJustThanks(text)).toEqual(expected);
  });
});

describe('pickFriendlyReaction()', () => {
  it('should return the picked emoji and record the cost under its own source', async () => {
    vi.mocked(getResponse).mockResolvedValue({ id: 'r1', result: { emoji: '🎉' } });
    expect(await pickFriendlyReaction('I got the job!!')).toEqual('🎉');
    expect(getResponse).toHaveBeenCalledWith(expect.objectContaining({ source: 'chatbot-friendly-reaction', input: 'I got the job!!' }));
  });

  it('should return null when the model fails', async () => {
    vi.mocked(getResponse).mockRejectedValue(new Error('429'));
    expect(await pickFriendlyReaction('hi')).toBeNull();
  });
});
