import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getTranscriptFromAudio } from '@services/openai/utils/get-transcript-from-audio';
import { sendLinkedMessage } from '@services/whatsapp/linked-sender';
import { getWhatsAppContact } from '@shared/whatsapp-outbox';
import { claimVoiceNote, saveVoiceTranscript } from './digest.repository';
import { transcribeVoiceNote } from './voice-notes';

vi.mock('@services/openai/utils/get-transcript-from-audio', () => ({ getTranscriptFromAudio: vi.fn() }));
vi.mock('@services/whatsapp/linked-sender', () => ({ sendLinkedMessage: vi.fn() }));
vi.mock('@shared/whatsapp-outbox', () => ({ getWhatsAppContact: vi.fn() }));
vi.mock('./digest.repository', () => ({ claimVoiceNote: vi.fn(), saveVoiceTranscript: vi.fn() }));

const PHONE = '5@s.whatsapp.net';
const contact = { _id: PHONE, savedName: 'Dana', updatedAt: new Date() };
const note = (overrides = {}) => ({
  message: { chatId: '9@lid', contactId: PHONE, chatName: 'Dana', messageId: 'b', sender: 'Dana', fromOwner: false, text: '[audio not processed]', sentAt: new Date() },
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

  it('should post the transcript in the chat and keep it for the digest', async () => {
    const voiceNote = note({ ephemeralExpiration: 60 });
    await transcribeVoiceNote(voiceNote);
    expect(saveVoiceTranscript).toHaveBeenCalledWith(voiceNote.message, 'שלום');
    expect(sendLinkedMessage).toHaveBeenCalledExactlyOnceWith(PHONE, 'Message transcription:\nשלום', 60);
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
