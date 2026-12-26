import type { Bot } from 'grammy';
import { getNewStreakRecord } from '@shared/trainer';
import { celebrateStreakRecord, CONFETTI_EFFECT_ID, hasLoggedRecordWorkout, sendCelebration } from './celebration';

vi.mock('@shared/trainer', () => ({ getNewStreakRecord: vi.fn() }));

describe('sendCelebration()', () => {
  const sendMessage = vi.fn();
  const bot = { api: { sendMessage } } as unknown as Bot;

  beforeEach(() => vi.resetAllMocks());

  it('should send the message once, with confetti', async () => {
    await sendCelebration(bot, 1, 'Yay', { parse_mode: 'Markdown' });
    expect(sendMessage).toHaveBeenCalledExactlyOnceWith(1, 'Yay', { parse_mode: 'Markdown', message_effect_id: CONFETTI_EFFECT_ID });
  });

  it('should still send the message when Telegram rejects the effect', async () => {
    sendMessage.mockRejectedValueOnce(new Error('EFFECT_ID_INVALID'));
    await sendCelebration(bot, 1, 'Yay');
    expect(sendMessage).toHaveBeenLastCalledWith(1, 'Yay', {});
  });
});

describe('celebrateStreakRecord()', () => {
  it.each([
    { record: 5, messages: 1 },
    { record: null, messages: 0 },
  ])('should send $messages message(s) when the record is $record', async ({ record, messages }) => {
    const sendMessage = vi.fn();
    vi.mocked(getNewStreakRecord).mockResolvedValue(record);
    await celebrateStreakRecord({ api: { sendMessage } } as unknown as Bot, 1);
    expect(sendMessage).toHaveBeenCalledTimes(messages);
  });
});

describe('hasLoggedRecordWorkout()', () => {
  test.each([
    { name: 'a new record', data: { stats: { brokeRecord: true, currentStreak: 5 } }, expected: true },
    { name: 'a usual workout', data: { stats: { brokeRecord: false, currentStreak: 2 } }, expected: false },
    { name: 'a workout check', data: { exercisedToday: true }, expected: false },
    { name: 'an error text', data: 'boom', expected: false },
  ])('should return $expected for $name', ({ data, expected }) => {
    expect(hasLoggedRecordWorkout([{ toolName: 'exercise_tracker', data }])).toEqual(expected);
  });
});
