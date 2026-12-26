import { getResponse } from '@services/openai';
import { buildNextStepsKeyboard, parseNextStepCallbackData } from './next-steps';
import { savePrompts } from './saved-prompts.repository';

vi.mock('@services/openai', async (importOriginal) => ({ ...(await importOriginal<object>()), getResponse: vi.fn() }));
vi.mock('./saved-prompts.repository', () => ({ savePrompts: vi.fn() }));

const ID = 'b'.repeat(24);
const EXCHANGE = { chatId: 1, prompt: 'When do Maccabi play?', reply: 'Sunday at 20:30, at home.' };

const mockSteps = (...steps: string[]) => vi.mocked(getResponse).mockResolvedValue({ id: 'r1', result: { steps } });

describe('buildNextStepsKeyboard()', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(savePrompts).mockResolvedValue(ID);
  });

  it('should save the labels and put only their id in the buttons', async () => {
    mockSteps('⏰ Remind me an hour before', '📊 Show the league table');

    const keyboard = await buildNextStepsKeyboard(EXCHANGE);

    expect(savePrompts).toHaveBeenCalledExactlyOnceWith(1, ['⏰ Remind me an hour before', '📊 Show the league table']);
    expect(keyboard?.inline_keyboard.flat()).toEqual([
      { text: '⏰ Remind me an hour before', callback_data: `next:${ID}:0` },
      { text: '📊 Show the league table', callback_data: `next:${ID}:1` },
    ]);
  });

  it('should record the cost under its own source', async () => {
    mockSteps();
    await buildNextStepsKeyboard(EXCHANGE);
    expect(getResponse).toHaveBeenCalledWith(expect.objectContaining({ source: 'chatbot-next-steps' }));
  });

  it('should keep at most three short, different labels', async () => {
    mockSteps('a', 'a', ' ', 'x'.repeat(41), 'b', 'c', 'd');
    await buildNextStepsKeyboard(EXCHANGE);
    expect(savePrompts).toHaveBeenCalledWith(1, ['a', 'b', 'c']);
  });

  it('should add nothing when no step fits', async () => {
    mockSteps();
    expect(await buildNextStepsKeyboard(EXCHANGE)).toBeNull();
    expect(savePrompts).not.toHaveBeenCalled();
  });

  it('should not call the model when the reply asks the user something', async () => {
    expect(await buildNextStepsKeyboard({ ...EXCHANGE, reply: 'Send it to dana@example.com?' })).toBeNull();
    expect(getResponse).not.toHaveBeenCalled();
  });
});

describe('parseNextStepCallbackData()', () => {
  test.each([
    { data: `next:${ID}:2`, expected: { id: ID, index: 2 } },
    { data: 'next:123:0', expected: null },
  ])('should parse $data', ({ data, expected }) => {
    expect(parseNextStepCallbackData(data)).toEqual(expected);
  });
});
