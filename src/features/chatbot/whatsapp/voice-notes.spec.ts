import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getTranscriptFromAudio } from '@services/openai/utils/get-transcript-from-audio';
import { sendLinkedMessage } from '@services/whatsapp/linked-sender';
import { claimWhatsAppTranscriptionHint, getWhatsAppContact, resumeWhatsAppVoiceTranscriptionFromChat, stopWhatsAppVoiceTranscriptionFromChat } from '@shared/whatsapp-outbox';
import { claimVoiceNote, saveVoiceTranscript } from './digest.repository';
import { handleTranscriptionCommand, transcribeVoiceNote } from './voice-notes';

vi.mock('@services/openai/utils/get-transcript-from-audio', () => ({ getTranscriptFromAudio: vi.fn() }));
vi.mock('@services/whatsapp/linked-sender', () => ({ sendLinkedMessage: vi.fn() }));
vi.mock('@shared/whatsapp-outbox', () => ({
  claimWhatsAppTranscriptionHint: vi.fn(),
  getWhatsAppContact: vi.fn(),
  resumeWhatsAppVoiceTranscriptionFromChat: vi.fn(),
  stopWhatsAppVoiceTranscriptionFromChat: vi.fn(),
}));
vi.mock('./digest.repository', () => ({ claimVoiceNote: vi.fn(), saveVoiceTranscript: vi.fn() }));

const PHONE = '5@s.whatsapp.net';
const contact = { _id: PHONE, savedName: 'Dana', updatedAt: new Date() };
const note = (overrides = {}) => ({
  message: { chatId: '9@lid', contactId: PHONE, chatName: 'Dana', messageId: 'b', sender: 'Dana', fromOwner: false, text: '[audio not processed]', sentAt: new Date() },
  original: { key: { id: 'b', remoteJid: '9@lid' } },
  seconds: 5,
  download: vi.fn().mockResolvedValue(Buffer.from('audio')),
  ...overrides,
});

describe('transcribeVoiceNote()', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getWhatsAppContact).mockResolvedValue({ ...contact, transcribeVoice: true });
    vi.mocked(claimVoiceNote).mockResolvedValue(true);
    vi.mocked(getTranscriptFromAudio).mockResolvedValue(' שלום ');
  });

  it('should post the transcript as a reply to the voice note and keep it for the digest', async () => {
    const voiceNote = note({ ephemeralExpiration: 60 });
    await transcribeVoiceNote(voiceNote);
    expect(saveVoiceTranscript).toHaveBeenCalledWith(voiceNote.message, 'שלום');
    expect(sendLinkedMessage).toHaveBeenCalledExactlyOnceWith(PHONE, 'תמלול ההודעה:\nשלום', { ephemeralExpiration: 60, replyTo: voiceNote.original });
  });

  it('should tell the chat how to stop transcription in its first transcript', async () => {
    vi.mocked(claimWhatsAppTranscriptionHint).mockResolvedValue(true);
    const voiceNote = note();
    await transcribeVoiceNote(voiceNote);
    expect(claimWhatsAppTranscriptionHint).toHaveBeenCalledWith(PHONE);
    expect(sendLinkedMessage).toHaveBeenCalledExactlyOnceWith(PHONE, 'תמלול ההודעה:\nשלום\n\nלא רוצים תמלול בשיחה הזו? שלחו: עצור תמלול', { replyTo: voiceNote.original });
  });

  it.each([
    { name: 'the chat is not turned on', arrange: () => vi.mocked(getWhatsAppContact).mockResolvedValue(contact), overrides: {} },
    { name: 'the chat is unknown', arrange: () => vi.mocked(getWhatsAppContact).mockResolvedValue(null), overrides: {} },
    { name: 'it was already handled', arrange: () => vi.mocked(claimVoiceNote).mockResolvedValue(false), overrides: {} },
    { name: 'it is too long', arrange: () => {}, overrides: { seconds: 5000 } },
    { name: 'it is old', arrange: () => {}, overrides: { message: { ...note().message, sentAt: new Date(Date.now() - 3_600_000) } } },
  ])('should not download or post when $name', async ({ arrange, overrides }) => {
    arrange();
    const voiceNote = note(overrides);
    await transcribeVoiceNote(voiceNote);
    expect(voiceNote.download).not.toHaveBeenCalled();
    expect(sendLinkedMessage).not.toHaveBeenCalled();
  });

  it('should not post an empty transcript', async () => {
    vi.mocked(getTranscriptFromAudio).mockResolvedValue(' ');
    await transcribeVoiceNote(note());
    expect(sendLinkedMessage).not.toHaveBeenCalled();
  });
});

describe('handleTranscriptionCommand()', () => {
  const notifyOwner = vi.fn();
  const message = (overrides = {}) => ({ ...note().message, text: 'עצור תמלול', ...overrides });

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(stopWhatsAppVoiceTranscriptionFromChat).mockResolvedValue(true);
    vi.mocked(resumeWhatsAppVoiceTranscriptionFromChat).mockResolvedValue(true);
  });

  it.each(['עצור תמלול', '  עצור   תמלול!! '])('should stop transcription, confirm in the chat and tell the owner for %j', async (text) => {
    await handleTranscriptionCommand(message({ text }), notifyOwner);
    expect(stopWhatsAppVoiceTranscriptionFromChat).toHaveBeenCalledExactlyOnceWith(PHONE);
    expect(sendLinkedMessage).toHaveBeenCalledExactlyOnceWith(PHONE, expect.stringContaining('כובה'));
    expect(notifyOwner).toHaveBeenCalledExactlyOnceWith('Dana turned voice transcription off in the WhatsApp chat "Dana".');
  });

  it('should turn transcription back on in a group by its chat id', async () => {
    await handleTranscriptionCommand(message({ chatId: '1@g.us', contactId: undefined, chatName: 'Family', text: 'הפעל תמלול' }), notifyOwner);
    expect(resumeWhatsAppVoiceTranscriptionFromChat).toHaveBeenCalledExactlyOnceWith('1@g.us');
    expect(sendLinkedMessage).toHaveBeenCalledExactlyOnceWith('1@g.us', expect.stringContaining('הופעל שוב'));
    expect(notifyOwner).toHaveBeenCalledExactlyOnceWith('Dana turned voice transcription back on in the WhatsApp chat "Family".');
  });

  it('should not tell the owner about their own command', async () => {
    await handleTranscriptionCommand(message({ fromOwner: true, sender: 'Me' }), notifyOwner);
    expect(sendLinkedMessage).toHaveBeenCalledOnce();
    expect(notifyOwner).not.toHaveBeenCalled();
  });

  it.each([
    { name: 'the phrase is part of a longer message', overrides: { text: 'אל תעצור תמלול בבקשה' } },
    { name: 'the message is old', overrides: { sentAt: new Date(Date.now() - 3_600_000) } },
  ])('should do nothing when $name', async ({ overrides }) => {
    await handleTranscriptionCommand(message(overrides), notifyOwner);
    expect(stopWhatsAppVoiceTranscriptionFromChat).not.toHaveBeenCalled();
    expect(sendLinkedMessage).not.toHaveBeenCalled();
  });

  it('should stay silent when nothing changed', async () => {
    vi.mocked(resumeWhatsAppVoiceTranscriptionFromChat).mockResolvedValue(false);
    await handleTranscriptionCommand(message({ text: 'הפעל תמלול' }), notifyOwner);
    expect(sendLinkedMessage).not.toHaveBeenCalled();
    expect(notifyOwner).not.toHaveBeenCalled();
  });
});
