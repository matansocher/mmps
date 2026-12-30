import type { Serialized } from '@langchain/core/load/serializable';
import { BOT_CONFIG } from '@src/features/chatbot/chatbot.config';
import { ChatbotController } from '@src/features/chatbot/chatbot.controller';
import { FILE_SUMMARY_MAX_BYTES } from '@src/features/chatbot/file-summary';
import { pickFriendlyReaction } from '@src/features/chatbot/friendly-reaction';
import { getBotReplyText, saveBotReply } from '@src/features/chatbot/reaction-controls';
import { buildNextStepsKeyboard, claimSavedPrompts, savePrompts } from '@src/features/chatbot/reply-actions';
import { buildToolImages } from '@src/features/chatbot/tool-images';
import type { ProcessMessageOptions } from '@src/features/chatbot/types';
import { fileToDataUrl } from '@src/features/chatbot/utils';
import { queueVideoSummaries } from '@src/features/chatbot/video-summary';
import { InlineKeyboard } from 'grammy';
import type { ReactionTypeEmoji } from 'grammy/types';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { enqueueJob } from '@core/queue';
import { deleteFile } from '@core/utils';
import { notify } from '@services/notifier';
import { getTranscriptFromAudio } from '@services/openai/utils/get-transcript-from-audio';
import { downloadFile } from '@services/telegram';
import { createReminder } from '@shared/reminders';
import { addExercise, getNewStreakRecord } from '@shared/trainer';
import {
  buildCallbackQueryUpdate,
  buildDocumentMessageUpdate,
  buildPhotoMessageUpdate,
  buildTextMessageUpdate,
  buildVoiceMessageUpdate,
  createTestBot,
  DEFAULT_USER_ID,
  resetUpdateBuilderCounters,
  simulateUpdate,
  type TestBot,
} from './harness';

vi.mock('@src/features/chatbot/video-summary', () => ({ queueVideoSummaries: vi.fn() }));
vi.mock('@src/features/chatbot/reply-actions/saved-prompts.repository', () => ({ claimSavedPrompts: vi.fn(), ensureSavedPromptsIndexes: vi.fn(), savePrompts: vi.fn() }));
vi.mock('@src/features/chatbot/reply-actions/next-steps', async (importOriginal) => ({ ...(await importOriginal<object>()), buildNextStepsKeyboard: vi.fn() }));
vi.mock('@core/queue', async (importOriginal) => ({ ...(await importOriginal<object>()), enqueueJob: vi.fn() }));
vi.mock('@src/features/chatbot/reaction-controls/reply.repository', () => ({ ensureBotReplyIndexes: vi.fn(), getBotReplyText: vi.fn(), saveBotReply: vi.fn() }));
vi.mock('@shared/reminders', async (importOriginal) => ({ ...(await importOriginal<object>()), createReminder: vi.fn() }));
vi.mock('@src/features/chatbot/friendly-reaction', async (importOriginal) => ({ ...(await importOriginal<object>()), pickFriendlyReaction: vi.fn() }));
vi.mock('@shared/trainer', async (importOriginal) => ({ ...(await importOriginal<object>()), addExercise: vi.fn(), getNewStreakRecord: vi.fn() }));
vi.mock('@services/notifier', () => ({ notify: vi.fn() }));
vi.mock('@services/openai/utils/get-transcript-from-audio', () => ({ getTranscriptFromAudio: vi.fn() }));
vi.mock('@src/features/chatbot/tool-images', () => ({ buildToolImages: vi.fn() }));
vi.mock('@src/features/chatbot/utils', async (importOriginal) => ({ ...(await importOriginal<object>()), fileToDataUrl: vi.fn() }));
vi.mock('@core/utils', async (importOriginal) => ({ ...(await importOriginal<object>()), deleteFile: vi.fn() }));
vi.mock('@services/telegram', async (importOriginal) => ({ ...(await importOriginal<object>()), downloadFile: vi.fn() }));

const SAVED_ID = 'a'.repeat(24);
const NON_OWNER_USER_ID = DEFAULT_USER_ID + 1;

describe('ChatbotController E2E', () => {
  let testBot: TestBot;
  let processMessage: ReturnType<typeof vi.fn>;
  let prepareSummary: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    resetUpdateBuilderCounters();
    testBot = createTestBot(BOT_CONFIG);
    processMessage = vi.fn().mockResolvedValue({ message: 'stub reply', toolResults: [] });
    vi.mocked(buildToolImages).mockResolvedValue([]);
    vi.mocked(queueVideoSummaries).mockReset();
    vi.mocked(buildNextStepsKeyboard).mockResolvedValue(null);
    vi.mocked(savePrompts).mockResolvedValue(SAVED_ID);
    vi.mocked(claimSavedPrompts).mockResolvedValue(null);
    vi.mocked(saveBotReply).mockResolvedValue(undefined);
    vi.mocked(getBotReplyText).mockResolvedValue('The offside rule');
    vi.mocked(pickFriendlyReaction).mockResolvedValue(null);
    vi.mocked(getNewStreakRecord).mockResolvedValue(null);
    vi.mocked(downloadFile).mockResolvedValue('/tmp/downloaded-file');
    vi.mocked(fileToDataUrl).mockResolvedValue('data:image/jpeg;base64,abc');
    vi.mocked(getTranscriptFromAudio).mockResolvedValue('transcribed text');
    const chatbotService = { processMessage } as any;
    const secretaryMessageService = { storeMessage: vi.fn(), hasSpokenWithChatToday: vi.fn(), buildDailySummaries: vi.fn(), clearMessagesBefore: vi.fn() } as any;
    const secretaryActionService = { execute: vi.fn() } as any;
    prepareSummary = vi.fn();
    const fileSummaryService = { prepareSummary } as any;
    const controller = new ChatbotController(chatbotService, testBot.bot, secretaryMessageService, secretaryActionService, fileSummaryService);
    controller.init();
  });

  it.each([true, false])('notifies business connection updates when enabled=%s', async (enabled) => {
    await simulateUpdate(testBot, {
      update_id: 1,
      business_connection: {
        id: 'new-connection-id',
        user: { id: DEFAULT_USER_ID, is_bot: false, first_name: 'Owner' },
        user_chat_id: DEFAULT_USER_ID,
        date: 1700000000,
        is_enabled: enabled,
      },
    });

    expect(notify).toHaveBeenCalledExactlyOnceWith(BOT_CONFIG, {
      action: 'business_connection',
      id: 'new-connection-id',
      enabled,
      userChatId: DEFAULT_USER_ID,
      plainText: enabled ? 'To use this connection, set OWNER_BUSINESS_CONNECTION_ID=new-connection-id and restart the app.' : 'This business connection is disabled.',
    });
    expect(processMessage).not.toHaveBeenCalled();
  });

  it('replies with the static greeting on /start', async () => {
    await simulateUpdate(testBot, buildTextMessageUpdate({ text: '/start' }));

    const sent = testBot.transport.callsByMethod('sendMessage');
    expect(sent).toHaveLength(1);
    expect(sent[0].payload.text).toContain('אני הצ׳אטבוט שלך');
    expect(processMessage).not.toHaveBeenCalled();
  });

  it('routes a plain text message through ChatbotService and sends the styled reply', async () => {
    await simulateUpdate(testBot, buildTextMessageUpdate({ text: 'what is the weather?' }));

    expect(processMessage).toHaveBeenCalledWith('what is the weather?', expect.any(Number), expect.objectContaining({ callbacks: expect.any(Array) }));

    const sent = testBot.transport.callsByMethod('sendRichMessage');
    expect(sent.length).toBeGreaterThanOrEqual(1);
    const reply = sent[sent.length - 1];
    expect(reply.payload.rich_message.markdown).toEqual('stub reply');
  });

  it('queues the video summaries after the reply', async () => {
    const toolResults = [{ toolName: 'summarize_video', data: { videoUrl: 'https://youtu.be/dQw4w9WgXcQ', request: 'summarize' } }];
    processMessage.mockResolvedValue({ message: 'On it!', toolResults });
    vi.mocked(queueVideoSummaries).mockImplementation(async () => {
      expect(testBot.transport.callsByMethod('sendRichMessage')).toHaveLength(1);
    });
    const update = buildTextMessageUpdate({ text: 'https://youtu.be/dQw4w9WgXcQ' });

    await simulateUpdate(testBot, update);

    expect(queueVideoSummaries).toHaveBeenCalledExactlyOnceWith({ chatId: update.message?.chat.id, messageId: update.message?.message_id, toolResults });
  });

  it('prefixes the prompt with the replied-to message text', async () => {
    const update = buildTextMessageUpdate({ text: 'remind me about this tomorrow' });
    (update.message as any).reply_to_message = { message_id: 1, date: 0, chat: update.message?.chat, text: 'Dentist on Sunday at 10:00' };

    await simulateUpdate(testBot, update);

    expect(processMessage).toHaveBeenCalledTimes(1);
    expect(processMessage.mock.calls[0][0]).toEqual('[Replying to: "Dentist on Sunday at 10:00"]\n\nremind me about this tomorrow');
  });

  it('ignores a text message from a non-owner and notifies the owner', async () => {
    await simulateUpdate(testBot, buildTextMessageUpdate({ text: 'hello bot', userId: NON_OWNER_USER_ID }));

    expect(processMessage).not.toHaveBeenCalled();
    expect(testBot.transport.callsByMethod('sendMessage')).toHaveLength(0);
    expect(testBot.transport.callsByMethod('sendRichMessage')).toHaveLength(0);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(BOT_CONFIG, { action: 'BLOCKED_MESSAGE' }, expect.objectContaining({ telegramUserId: NON_OWNER_USER_ID }));
  });

  it('ignores /start from a non-owner and notifies the owner', async () => {
    await simulateUpdate(testBot, buildTextMessageUpdate({ text: '/start', userId: NON_OWNER_USER_ID }));

    expect(testBot.transport.callsByMethod('sendMessage')).toHaveLength(0);
    expect(processMessage).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('does not notify when the owner sends a message', async () => {
    await simulateUpdate(testBot, buildTextMessageUpdate({ text: 'hi there' }));

    expect(processMessage).toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it('rejects oversized documents before summarization', async () => {
    await simulateUpdate(
      testBot,
      buildDocumentMessageUpdate({
        filename: 'large.pdf',
        mimeType: 'application/pdf',
        fileSize: FILE_SUMMARY_MAX_BYTES + 1,
      }),
    );

    expect(prepareSummary).not.toHaveBeenCalled();
    expect(processMessage).not.toHaveBeenCalled();
    expect(testBot.transport.textsSent()[0]).toContain('too large');
  });

  it.each([
    { name: 'text', update: () => buildTextMessageUpdate({ text: 'show me a chart' }) },
    { name: 'photo', update: () => buildPhotoMessageUpdate({ caption: 'what is this?' }) },
    { name: 'voice', update: () => buildVoiceMessageUpdate() },
  ])('sends tool images before the reply for $name messages', async ({ update }) => {
    vi.mocked(buildToolImages).mockResolvedValue([{ fileName: 'chart.png', image: Buffer.from('png') }]);

    await simulateUpdate(testBot, update());

    const methods = testBot.transport.calls.map(({ method }) => method).filter((method) => method === 'sendPhoto' || method === 'sendRichMessage');
    expect(methods).toEqual(['sendPhoto', 'sendRichMessage']);
  });

  it('sends tool images for document messages', async () => {
    prepareSummary.mockResolvedValue({ prompt: 'summarize', images: [] });
    vi.mocked(buildToolImages).mockResolvedValue([{ fileName: 'table.png', image: Buffer.from('png') }]);

    await simulateUpdate(testBot, buildDocumentMessageUpdate({ filename: 'doc.pdf', mimeType: 'application/pdf', fileSize: 1000 }));

    expect(testBot.transport.callsByMethod('sendPhoto')).toHaveLength(1);
    expect(deleteFile).toHaveBeenCalledWith('/tmp/downloaded-file');
  });

  it('prefixes the document prompt with the replied-to message text', async () => {
    prepareSummary.mockResolvedValue({ prompt: 'summarize', images: [] });
    const update = buildDocumentMessageUpdate({ filename: 'doc.pdf', mimeType: 'application/pdf', fileSize: 1000 });
    (update.message as any).reply_to_message = { message_id: 1, date: 0, chat: update.message?.chat, text: 'Compare it with last year' };

    await simulateUpdate(testBot, update);

    expect(processMessage.mock.calls[0][0]).toEqual('[Replying to: "Compare it with last year"]\n\nsummarize');
  });

  it('passes the photo to the agent and deletes the downloaded file', async () => {
    await simulateUpdate(testBot, buildPhotoMessageUpdate({ caption: 'what is this?' }));

    expect(processMessage).toHaveBeenCalledWith('what is this?', expect.any(Number), expect.objectContaining({ images: ['data:image/jpeg;base64,abc'], callbacks: expect.any(Array) }));
    expect(deleteFile).toHaveBeenCalledWith('/tmp/downloaded-file');
  });

  it('deletes the voice file and tells the user when transcription fails', async () => {
    vi.mocked(getTranscriptFromAudio).mockRejectedValue(new Error('whisper down'));

    await expect(simulateUpdate(testBot, buildVoiceMessageUpdate())).rejects.toThrow('whisper down');

    expect(deleteFile).toHaveBeenCalledWith('/tmp/downloaded-file');
    expect(processMessage).not.toHaveBeenCalled();
    expect(testBot.transport.textsSent()).toEqual([expect.stringContaining('לא הצלחתי לקרוא את הקובץ')]);
  });

  const buttons = (payload: { readonly reply_markup?: InlineKeyboard } | undefined): (string | undefined)[] =>
    payload?.reply_markup?.inline_keyboard.flat().map((button) => ('callback_data' in button ? button.callback_data : undefined)) ?? [];
  const lastPayload = (method: string) => testBot.transport.callsByMethod(method).at(-1)?.payload;
  // Stands in for the agent: runs one tool in the turn's callbacks.
  const useTool = (name: string, args: object, error?: Error) => async (_prompt: string, _chatId: number, options: ProcessMessageOptions) => {
    for (const callback of options.callbacks ?? []) {
      callback.handleToolStart?.({} as Serialized, JSON.stringify(args), 'r1', undefined, undefined, undefined, name);
      if (error) callback.handleToolError?.(error, 'r1');
      else callback.handleToolEnd?.('ok', 'r1');
    }
  };

  describe('live reply', () => {
    // Stands in for the agent: writes the text in the turn's callbacks and lets the draft go out.
    const write = async (text: string, { callbacks = [] }: ProcessMessageOptions) => {
      for (const callback of callbacks) callback.handleLLMNewToken?.(text, { prompt: 0, completion: 0 }, 'llm1');
      await new Promise((resolve) => setTimeout(resolve, 10));
    };
    const methods = () => testBot.transport.calls.map(({ method }) => method).filter((method) => method === 'sendRichMessageDraft' || method === 'sendRichMessage');

    it('shows the reply as a draft before sending it', async () => {
      processMessage.mockImplementation(async (_prompt: string, _chatId: number, options: ProcessMessageOptions) => {
        await write('Maccabi play on Saturday at 20:30', options);
        return { message: 'Maccabi play on Saturday at 20:30.', toolResults: [] };
      });

      await simulateUpdate(testBot, buildTextMessageUpdate({ text: 'when do Maccabi play?' }));

      expect(methods()).toEqual(['sendRichMessageDraft', 'sendRichMessage']);
      expect(lastPayload('sendRichMessageDraft')?.rich_message.markdown).toEqual('Maccabi play on Saturday at 20:30');
      expect(lastPayload('sendRichMessage')?.rich_message.markdown).toEqual('Maccabi play on Saturday at 20:30.');
    });

    it('sends the reply even when drafts fail', async () => {
      processMessage.mockImplementation(async (_prompt: string, _chatId: number, options: ProcessMessageOptions) => {
        vi.spyOn(testBot.bot.api, 'sendRichMessageDraft').mockRejectedValue(new Error('bad markdown'));
        await write('Maccabi play on **Saturday', options);
        return { message: 'Maccabi play on **Saturday**', toolResults: [] };
      });

      await simulateUpdate(testBot, buildTextMessageUpdate({ text: 'when do Maccabi play?' }));

      expect(lastPayload('sendRichMessage')?.rich_message.markdown).toEqual('Maccabi play on **Saturday**');
    });
  });

  describe('next steps', () => {
    it('adds the suggested buttons to the reply after sending it', async () => {
      const keyboard = new InlineKeyboard().text('More', 'next:x:0');
      vi.mocked(buildNextStepsKeyboard).mockResolvedValue(keyboard);

      await simulateUpdate(testBot, buildTextMessageUpdate({ text: 'when do Maccabi play?' }));

      await vi.waitFor(() => expect(lastPayload('editMessageReplyMarkup')?.reply_markup).toEqual(keyboard));
      expect(buildNextStepsKeyboard).toHaveBeenCalledWith({ chatId: expect.any(Number), prompt: 'when do Maccabi play?', reply: 'stub reply' });
    });

    it('runs the tapped label as a normal message', async () => {
      vi.mocked(claimSavedPrompts).mockResolvedValue(['⏰ Remind me', '📊 League table']);

      await simulateUpdate(testBot, buildCallbackQueryUpdate({ data: `next:${SAVED_ID}:1` }));

      expect(testBot.transport.textsSent()).toContain('📊 League table');
      expect(processMessage).toHaveBeenCalledExactlyOnceWith('📊 League table', expect.any(Number), expect.objectContaining({ source: 'chatbot-chat' }));
    });

    it.each([
      { name: 'an expired button', userId: DEFAULT_USER_ID },
      { name: 'someone else', userId: NON_OWNER_USER_ID },
    ])('does nothing for $name', async ({ userId }) => {
      await simulateUpdate(testBot, buildCallbackQueryUpdate({ data: `next:${SAVED_ID}:0`, userId }));
      expect(processMessage).not.toHaveBeenCalled();
    });
  });

  describe('receipts', () => {
    const toolResults = [{ toolName: 'smart_reminders', data: { success: true, reminderId: 'r1', reminder: { message: 'Call the garage', dueDate: '2030-05-12T07:00:00.000Z' } } }];

    it('replaces a bare confirmation with the receipt', async () => {
      processMessage.mockResolvedValue({ message: '✅', toolResults });

      await simulateUpdate(testBot, buildTextMessageUpdate({ text: 'remind me to call the garage' }));

      expect(testBot.transport.callsByMethod('sendRichMessage')).toHaveLength(0);
      expect(lastPayload('sendMessage')?.text).toContain('⏰ Call the garage');
      expect(buttons(lastPayload('sendMessage'))).toEqual(['receipt:undo:reminder:r1', 'receipt:later:reminder:r1', 'receipt:edit:reminder:r1']);
      expect(buildNextStepsKeyboard).not.toHaveBeenCalled();
    });

    it('keeps a reply that says more than the receipt', async () => {
      processMessage.mockResolvedValue({ message: 'This overlaps with your dentist.', toolResults });
      await simulateUpdate(testBot, buildTextMessageUpdate({ text: 'remind me to call the garage' }));
      expect(testBot.transport.callsByMethod('sendRichMessage')).toHaveLength(1);
    });
  });

  describe('failures', () => {
    const failed = { message: 'Sorry', toolResults: [], failure: 'timeout' };
    const RETRY_BUTTONS = [`retry:now:${SAVED_ID}`, `retry:later:${SAVED_ID}`];

    it('says what broke and offers a retry', async () => {
      processMessage.mockResolvedValue(failed);

      await simulateUpdate(testBot, buildTextMessageUpdate({ text: 'plan my trip' }));

      expect(lastPayload('sendMessage')?.text).toContain('יותר מדי זמן');
      expect(buttons(lastPayload('sendMessage'))).toEqual(RETRY_BUTTONS);
      expect(savePrompts).toHaveBeenCalledWith(expect.any(Number), ['plan my trip']);
    });

    it('offers no retry when something may have been changed', async () => {
      processMessage.mockImplementation(async (...args: [string, number, ProcessMessageOptions]) => {
        await useTool('smart_reminders', { action: 'create' })(...args);
        return failed;
      });

      await simulateUpdate(testBot, buildTextMessageUpdate({ text: 'remind me' }));

      expect(lastPayload('sendMessage')?.text).toContain('ייתכן שחלק מהפעולות כבר בוצעו');
      expect(savePrompts).not.toHaveBeenCalled();
    });

    it('offers a retry on the reply when a service was down', async () => {
      processMessage.mockImplementation(async (...args: [string, number, ProcessMessageOptions]) => {
        await useTool('israel_rail', {}, Object.assign(new Error('down'), { status: 503 }))(...args);
        return { message: 'The railway site is not answering.', toolResults: [] };
      });

      await simulateUpdate(testBot, buildTextMessageUpdate({ text: 'trains to Haifa?' }));

      expect(buttons(lastPayload('sendRichMessage'))).toEqual(RETRY_BUTTONS);
      expect(buildNextStepsKeyboard).not.toHaveBeenCalled();
    });

    it('runs the saved message again right away', async () => {
      vi.mocked(claimSavedPrompts).mockResolvedValue(['plan my trip']);
      await simulateUpdate(testBot, buildCallbackQueryUpdate({ data: RETRY_BUTTONS[0] }));
      expect(processMessage).toHaveBeenCalledExactlyOnceWith('plan my trip', expect.any(Number), expect.anything());
    });

    it('queues the saved message for later', async () => {
      vi.mocked(claimSavedPrompts).mockResolvedValue(['plan my trip']);
      await simulateUpdate(testBot, buildCallbackQueryUpdate({ data: RETRY_BUTTONS[1] }));
      expect(processMessage).not.toHaveBeenCalled();
      expect(enqueueJob).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ type: 'chat-retry' }), expect.objectContaining({ prompt: 'plan my trip' }), { runAt: expect.any(Date) });
    });
  });

  describe('reaction controls', () => {
    const react = (emoji: ReactionTypeEmoji['emoji'], userId = DEFAULT_USER_ID) =>
      simulateUpdate(testBot, {
        update_id: 1,
        message_reaction: {
          chat: { id: DEFAULT_USER_ID, type: 'private', first_name: 'Owner' },
          message_id: 77,
          user: { id: userId, is_bot: false, first_name: 'Owner' },
          date: 1700000000,
          old_reaction: [],
          new_reaction: [{ type: 'emoji', emoji }],
        },
      });

    it('asks Telegram for reactions on top of the default updates', () => {
      expect(BOT_CONFIG.allowedUpdates).toEqual(expect.arrayContaining(['message', 'callback_query', 'business_message', 'business_connection', 'message_reaction']));
    });

    it('remembers which message holds which reply', async () => {
      await simulateUpdate(testBot, buildTextMessageUpdate({ text: 'explain offside' }));
      expect(saveBotReply).toHaveBeenCalledExactlyOnceWith(expect.any(Number), expect.any(Number), 'stub reply');
    });

    it.each(['🤯', '👎', '✍'] as const)('turns %s into a request about the reply, with its own cost source', async (emoji) => {
      await react(emoji);
      expect(getBotReplyText).toHaveBeenCalledWith(DEFAULT_USER_ID, 77);
      expect(processMessage).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('The offside rule'), DEFAULT_USER_ID, expect.objectContaining({ source: 'chatbot-reaction-controls' }));
    });

    it('sets a reminder for 😴 without using the agent', async () => {
      await react('😴');
      expect(createReminder).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message: 'The offside rule' }));
      expect(processMessage).not.toHaveBeenCalled();
    });

    it('ignores other reactions, other people and unknown messages', async () => {
      await react('👍');
      await react('🤯', NON_OWNER_USER_ID);
      vi.mocked(getBotReplyText).mockResolvedValue(null);
      await react('🤯');
      expect(processMessage).not.toHaveBeenCalled();
    });
  });

  describe('friendly reactions', () => {
    const reactions = () => testBot.transport.callsByMethod('setMessageReaction').map(({ payload }) => payload.reaction[0].emoji);

    it('swaps the thinking reaction for one that fits', async () => {
      vi.mocked(pickFriendlyReaction).mockResolvedValue('🎉');
      await simulateUpdate(testBot, buildTextMessageUpdate({ text: 'I got the job!!' }));
      await vi.waitFor(() => expect(reactions()).toEqual(['🤔', '🎉']));
    });

    it("fits the reaction to the user's own words only", async () => {
      const update = buildTextMessageUpdate({ text: 'so funny' });
      Object.assign(update.message ?? {}, { reply_to_message: { message_id: 1, date: 0, chat: update.message?.chat, text: 'A long earlier reply' } });
      await simulateUpdate(testBot, update);
      expect(pickFriendlyReaction).toHaveBeenCalledExactlyOnceWith('so funny');
    });

    it('spends no pick on a tapped button', async () => {
      vi.mocked(claimSavedPrompts).mockResolvedValue(['📊 League table']);
      await simulateUpdate(testBot, buildCallbackQueryUpdate({ data: `next:${SAVED_ID}:0` }));
      expect(processMessage).toHaveBeenCalledOnce();
      expect(pickFriendlyReaction).not.toHaveBeenCalled();
    });

    it('answers a plain thanks with a reaction only, without any AI call', async () => {
      await simulateUpdate(testBot, buildTextMessageUpdate({ text: 'thanks!' }));
      expect(reactions()).toEqual(['❤']);
      expect(processMessage).not.toHaveBeenCalled();
      expect(pickFriendlyReaction).not.toHaveBeenCalled();
    });
  });

  describe('celebrations', () => {
    const confetti = () => testBot.transport.callsByMethod('sendMessage').filter(({ payload }) => payload.message_effect_id);
    const logged = (brokeRecord: boolean) => ({ message: 'Nice!', toolResults: [{ toolName: 'exercise_tracker', data: { stats: { brokeRecord } } }] });

    it('celebrates a new streak record from the chat', async () => {
      vi.mocked(getNewStreakRecord).mockResolvedValue(5);
      processMessage.mockResolvedValue(logged(true));
      await simulateUpdate(testBot, buildTextMessageUpdate({ text: 'done, 5k' }));
      expect(confetti().map(({ payload }) => payload.text)).toEqual([expect.stringContaining('5')]);
    });

    it('does not celebrate a usual workout', async () => {
      processMessage.mockResolvedValue(logged(false));
      await simulateUpdate(testBot, buildTextMessageUpdate({ text: 'done, 5k' }));
      expect(confetti()).toHaveLength(0);
    });

    it.each([
      { isFirstToday: true, expected: 1 },
      { isFirstToday: false, expected: 0 },
    ])('sends $expected celebration(s) from the workout button when isFirstToday=$isFirstToday', async ({ isFirstToday, expected }) => {
      vi.mocked(addExercise).mockResolvedValue(isFirstToday);
      vi.mocked(getNewStreakRecord).mockResolvedValue(5);
      await simulateUpdate(testBot, buildCallbackQueryUpdate({ data: 'exercise:done' }));
      expect(confetti()).toHaveLength(expected);
    });
  });
});
