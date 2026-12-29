import type { Bot } from 'grammy';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getTranscriptFromAudio } from '@services/openai/utils/get-transcript-from-audio';
import { downloadFile } from '@services/telegram';
import { ChatbotController } from './chatbot.controller';
import type { ChatbotService } from './chatbot.service';
import type { FileSummaryService } from './file-summary';
import type { SecretaryActionService, SecretaryMessageService } from './secretary';
import { claimTranscriptionHint, isTranscriptionOff, setTranscriptionOff } from './secretary/mongo/chat-settings.repository';

const { OWNER_ID, WIFE_ID } = vi.hoisted(() => ({ OWNER_ID: 1, WIFE_ID: 2 }));

vi.mock('@core/config', async (importOriginal) => ({ ...(await importOriginal<object>()), MY_USER_ID: OWNER_ID, WIFE_USER_ID: WIFE_ID }));
vi.mock('@core/utils', async (importOriginal) => ({ ...(await importOriginal<object>()), deleteFile: vi.fn() }));
vi.mock('@services/openai/utils/get-transcript-from-audio', () => ({ getTranscriptFromAudio: vi.fn() }));
vi.mock('@services/telegram', async (importOriginal) => ({ ...(await importOriginal<object>()), downloadFile: vi.fn() }));
vi.mock('./secretary/mongo/chat-settings.repository', () => ({ claimTranscriptionHint: vi.fn(), isTranscriptionOff: vi.fn(), setTranscriptionOff: vi.fn() }));

const OTHER_ID = 3;
const STOP = 'הפסק תמלול';
const RESUME = 'הפעל תמלול';
const IN_CHAT = { business_connection_id: 'connection' };
const HINT = 'לא רוצים תמלול בשיחה הזו? שלחו: הפסק תמלול';

describe('ChatbotController business messages', () => {
  const sendMessage = vi.fn();
  const storeMessage = vi.fn();
  const on = vi.fn();

  const receive = async (content: object, { chatId = WIFE_ID, fromId = WIFE_ID } = {}) => {
    const from = { id: fromId, first_name: fromId === OWNER_ID ? 'Owner' : 'Dana' };
    const businessMessage = { chat: { id: chatId }, from, date: Math.floor(Date.now() / 1000), ...IN_CHAT, ...content };
    const handler = on.mock.calls.find(([filter]) => filter === 'business_message')?.[1];
    await handler({ from, businessMessage });
  };

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(downloadFile).mockResolvedValue('/tmp/voice.ogg');
    vi.mocked(getTranscriptFromAudio).mockResolvedValue('שלום');
    vi.mocked(isTranscriptionOff).mockResolvedValue(false);
    vi.mocked(claimTranscriptionHint).mockResolvedValue(false);
    vi.mocked(setTranscriptionOff).mockResolvedValue(true);
    const bot = { on, command: vi.fn(), callbackQuery: vi.fn(), reaction: vi.fn(), api: { sendMessage } } as unknown as Bot;
    new ChatbotController({} as ChatbotService, bot, { storeMessage } as unknown as SecretaryMessageService, {} as SecretaryActionService, {} as FileSummaryService).init();
  });

  describe('commands', () => {
    it.each([
      { text: STOP, off: true, reply: 'כובה בשיחה', state: 'כובה' },
      { text: ' הפסק   תמלול!! ', off: true, reply: 'כובה בשיחה', state: 'כובה' },
      { text: RESUME, off: false, reply: 'הופעל בשיחה', state: 'הופעל מחדש' },
    ])('should switch, confirm in the chat and tell the owner when the wife sends $text', async ({ text, off, reply, state }) => {
      await receive({ text });
      expect(setTranscriptionOff).toHaveBeenCalledExactlyOnceWith(WIFE_ID, off);
      expect(sendMessage.mock.calls).toEqual([
        [WIFE_ID, expect.stringContaining(reply), IN_CHAT],
        [OWNER_ID, `תמלול ההודעות הקוליות ${state} על ידי Dana בשיחת הטלגרם שלכם.`],
      ]);
      expect(storeMessage).toHaveBeenCalledOnce();
    });

    it.each([
      { text: STOP, off: true, reply: 'כובה בשיחה' },
      { text: RESUME, off: false, reply: 'הופעל בשיחה' },
    ])('should switch and only confirm in the chat when the owner sends $text', async ({ text, off, reply }) => {
      await receive({ text }, { fromId: OWNER_ID });
      expect(setTranscriptionOff).toHaveBeenCalledExactlyOnceWith(WIFE_ID, off);
      expect(sendMessage).toHaveBeenCalledExactlyOnceWith(WIFE_ID, expect.stringContaining(reply), IN_CHAT);
    });

    it.each([
      { text: STOP, reply: 'כבר כבוי' },
      { text: RESUME, reply: 'כבר פועל' },
    ])('should reply that nothing changed for $text, without telling the owner', async ({ text, reply }) => {
      vi.mocked(setTranscriptionOff).mockResolvedValue(false);
      await receive({ text });
      expect(sendMessage).toHaveBeenCalledExactlyOnceWith(WIFE_ID, expect.stringContaining(reply), IN_CHAT);
    });

    it('should tell the owner when the confirmation could not be sent', async () => {
      sendMessage.mockRejectedValueOnce(new Error('Bad Request'));
      await receive({ text: STOP }, { fromId: OWNER_ID });
      expect(sendMessage).toHaveBeenCalledTimes(2);
      expect(sendMessage).toHaveBeenLastCalledWith(OWNER_ID, 'תמלול ההודעות הקוליות כובה בשיחת הטלגרם שלכם, אבל לא הצלחתי לאשר את זה בשיחה.');
    });

    it.each([
      { name: 'the phrase is part of a longer message', content: { text: 'בבקשה הפסק תמלול עכשיו' }, chatId: WIFE_ID },
      { name: 'the message is old', content: { text: STOP, date: Math.floor(Date.now() / 1000) - 3600 }, chatId: WIFE_ID },
      { name: 'the phrase is a caption', content: { caption: STOP }, chatId: WIFE_ID },
      { name: 'it is another chat', content: { text: STOP }, chatId: OTHER_ID },
    ])('should only store the message when $name', async ({ content, chatId }) => {
      await receive(content, { chatId });
      expect(setTranscriptionOff).not.toHaveBeenCalled();
      expect(sendMessage).not.toHaveBeenCalled();
      expect(storeMessage).toHaveBeenCalledOnce();
    });
  });

  describe('voice notes', () => {
    const voice = { voice: { file_id: 'voice' } };

    it('should post and store the transcript by default', async () => {
      await receive(voice);
      expect(sendMessage).toHaveBeenCalledExactlyOnceWith(WIFE_ID, 'תמלול ההודעה:\nשלום', IN_CHAT);
      expect(storeMessage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: 'שלום', transcribed: true }));
    });

    it('should add the hint to the first transcript only, and never store it', async () => {
      vi.mocked(claimTranscriptionHint).mockResolvedValueOnce(true);
      await receive(voice);
      await receive(voice);
      expect(sendMessage.mock.calls.map(([, text]) => text)).toEqual([`תמלול ההודעה:\nשלום\n\n${HINT}`, 'תמלול ההודעה:\nשלום']);
      expect(storeMessage.mock.calls.map(([{ text }]) => text)).toEqual(['שלום', 'שלום']);
    });

    it('should not use up the hint when there is no transcript', async () => {
      vi.mocked(getTranscriptFromAudio).mockResolvedValue('');
      await receive(voice);
      expect(claimTranscriptionHint).not.toHaveBeenCalled();
      expect(sendMessage).not.toHaveBeenCalled();
    });

    it.each([{ content: voice }, { content: { audio: { file_id: 'audio' } } }])('should ignore $content when transcription is off', async ({ content }) => {
      vi.mocked(isTranscriptionOff).mockResolvedValue(true);
      await receive(content);
      expect(downloadFile).not.toHaveBeenCalled();
      expect(getTranscriptFromAudio).not.toHaveBeenCalled();
      expect(sendMessage).not.toHaveBeenCalled();
      expect(storeMessage).not.toHaveBeenCalled();
    });

    it('should still store text messages when transcription is off', async () => {
      vi.mocked(isTranscriptionOff).mockResolvedValue(true);
      await receive({ text: 'היי' });
      expect(storeMessage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: 'היי' }));
    });

    it('should keep transcribing other chats without the setting or the hint', async () => {
      await receive(voice, { chatId: OTHER_ID, fromId: OTHER_ID });
      expect(isTranscriptionOff).not.toHaveBeenCalled();
      expect(claimTranscriptionHint).not.toHaveBeenCalled();
      expect(sendMessage).toHaveBeenCalledExactlyOnceWith(OTHER_ID, 'תמלול ההודעה:\nשלום', IN_CHAT);
      expect(storeMessage).toHaveBeenCalledOnce();
    });
  });
});
