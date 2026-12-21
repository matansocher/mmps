import type { Bot } from 'grammy';
import { getTodayExercise } from '@shared/trainer';
import type { Exercise } from '@shared/trainer';
import type { ChatbotService } from '../chatbot.service';
import { parseExerciseCallbackData } from './exercise-actions';
import { exerciseReminder } from './exercise-reminder';

vi.mock('@shared/trainer', () => ({ getTodayExercise: vi.fn() }));

describe('exerciseReminder()', () => {
  const sendMessage = vi.fn();
  const processMessage = vi.fn();
  const bot = { api: { sendMessage } } as unknown as Bot;
  const chatbotService = { processMessage } as unknown as ChatbotService;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getTodayExercise).mockResolvedValue(null);
    processMessage.mockResolvedValue({ message: 'Go train!' });
  });

  it('should not spend a model call or disturb the user who already exercised', async () => {
    vi.mocked(getTodayExercise).mockResolvedValue({ chatId: 1 } as Exercise);

    await exerciseReminder(bot, chatbotService);

    expect(processMessage).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('should send the reminder with buttons the callback handler understands', async () => {
    await exerciseReminder(bot, chatbotService);

    const [, message, { reply_markup: keyboard }] = sendMessage.mock.calls[0];
    const actions = keyboard.inline_keyboard.flat().map((button: { readonly callback_data: string }) => parseExerciseCallbackData(button.callback_data));
    expect(message).toEqual('Go train!');
    expect(actions).toEqual(['done', 'skip', 'remind']);
  });

  it('should swallow a failed model call without sending anything', async () => {
    processMessage.mockRejectedValue(new Error('timeout'));

    await exerciseReminder(bot, chatbotService);

    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('should swallow a failed send, so the job never runs the agent turn again', async () => {
    sendMessage.mockRejectedValue(new Error("Bad Request: can't parse entities"));

    await expect(exerciseReminder(bot, chatbotService)).resolves.toBeUndefined();

    expect(processMessage).toHaveBeenCalledTimes(1);
  });
});

describe('parseExerciseCallbackData()', () => {
  test.each([{ data: 'reminder:done' }, { data: 'exercise:delete' }, { data: 'exercise' }, { data: '' }])('should ignore "$data"', ({ data }) => {
    expect(parseExerciseCallbackData(data)).toEqual(null);
  });
});
