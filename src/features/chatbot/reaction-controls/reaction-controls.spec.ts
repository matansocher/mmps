import { createReminder } from '@shared/reminders';
import { buildReactionPrompt, remindTomorrow } from './reaction-controls';

vi.mock('@core/config', async (importOriginal) => ({ ...(await importOriginal<object>()), MY_USER_ID: 1 }));
vi.mock('@shared/reminders', async (importOriginal) => ({ ...(await importOriginal<object>()), createReminder: vi.fn() }));

describe('buildReactionPrompt()', () => {
  test.each([
    { reaction: '🤯' as const, expected: 'simpler' },
    { reaction: '👎' as const, expected: 'different approach' },
    { reaction: '✍' as const, expected: 'long-term memory' },
  ])('should quote the reply and ask for the $reaction request', ({ reaction, expected }) => {
    const prompt = buildReactionPrompt(reaction, 'The offside rule works like this');
    expect(prompt).toContain('[Replying to: "The offside rule works like this"]');
    expect(prompt).toContain(expected);
  });
});

describe('remindTomorrow()', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-08-10T16:00:00Z') });
    vi.mocked(createReminder).mockReset();
  });

  afterEach(() => vi.useRealTimers());

  it('should set a reminder for tomorrow morning, without markdown that could break it', async () => {
    const confirmation = await remindTomorrow('**Read** the [guide]');

    expect(createReminder).toHaveBeenCalledExactlyOnceWith({ chatId: 1, message: 'Read   the  guide', dueDate: new Date('2026-08-11T06:00:00Z') });
    expect(confirmation).toContain('09:00');
  });

  it('should cut a long reply', async () => {
    await remindTomorrow('a'.repeat(900));
    expect(vi.mocked(createReminder).mock.calls[0][0].message).toHaveLength(501);
  });
});
