import { ObjectId } from 'mongodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createWhatsAppDraft,
  deletePersonFact,
  findWhatsAppGroupByNickname,
  getPersonFacts,
  getRecentWhatsAppChats,
  getWhatsAppChatsWithSettings,
  getWhatsAppContact,
  getWhatsAppGroupsWithNicknames,
  removeWhatsAppGroupNickname,
  saveWhatsAppGroupNickname,
  searchWhatsAppContacts,
  searchWhatsAppMessages,
  setWhatsAppSuggestions,
  setWhatsAppVoiceTranscription,
} from '@shared/whatsapp-outbox';
import { whatsappTool } from './whatsapp.tool';

vi.mock('@shared/whatsapp-outbox', async () => ({
  ...(await vi.importActual<typeof import('@shared/whatsapp-outbox/utils')>('@shared/whatsapp-outbox/utils')),
  createWhatsAppDraft: vi.fn(),
  deletePersonFact: vi.fn(),
  findWhatsAppGroupByNickname: vi.fn(),
  getPersonFacts: vi.fn(),
  getRecentWhatsAppChats: vi.fn(),
  getWhatsAppChatsWithSettings: vi.fn(),
  getWhatsAppContact: vi.fn(),
  getWhatsAppGroupsWithNicknames: vi.fn(),
  removeWhatsAppGroupNickname: vi.fn(),
  saveWhatsAppGroupNickname: vi.fn(),
  searchWhatsAppContacts: vi.fn(),
  searchWhatsAppMessages: vi.fn(),
  setWhatsAppSuggestions: vi.fn(),
  setWhatsAppVoiceTranscription: vi.fn(),
}));

const PHONE = '972501234567@s.whatsapp.net';
const run = async (input: Parameters<typeof whatsappTool.invoke>[0]) => JSON.parse(String(await whatsappTool.invoke(input)));

const GROUP = { _id: '1@g.us', savedName: 'Thursday football', updatedAt: new Date() };
const PEOPLE = [
  ['רן', 'Ran'],
  ['עידן', 'Idan'],
];

describe('whatsappTool', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(createWhatsAppDraft).mockImplementation(async (data) => ({ ...data, _id: new ObjectId(), status: 'pending', createdAt: new Date(), expiresAt: new Date() }));
  });

  it('should find contacts', async () => {
    vi.mocked(searchWhatsAppContacts).mockResolvedValue([{ _id: PHONE, savedName: 'Dana', updatedAt: new Date() }]);
    expect((await run({ action: 'find_contact', query: 'dan' })).contacts).toEqual([{ contactId: PHONE, name: 'Dana', kind: 'person', phone: '+972501234567' }]);
  });

  it('should find the group saved for a nickname', async () => {
    vi.mocked(findWhatsAppGroupByNickname).mockResolvedValue(GROUP);
    expect((await run({ action: 'find_group', people: PEOPLE })).group).toEqual({ contactId: '1@g.us', name: 'Thursday football' });
    expect(findWhatsAppGroupByNickname).toHaveBeenCalledWith(PEOPLE);
  });

  it('should ask for the group when none is saved', async () => {
    vi.mocked(findWhatsAppGroupByNickname).mockResolvedValue(undefined);
    expect(await run({ action: 'find_group', people: PEOPLE })).toEqual({ success: true, group: null, note: expect.stringContaining('Ask the user') });
  });

  it('should save a nickname only for a known group', async () => {
    vi.mocked(getWhatsAppContact).mockResolvedValueOnce(null).mockResolvedValueOnce({ _id: PHONE, savedName: 'Dana', updatedAt: new Date() }).mockResolvedValueOnce(GROUP);
    expect((await run({ action: 'save_nickname', contactId: 'x', people: PEOPLE })).success).toEqual(false);
    expect((await run({ action: 'save_nickname', contactId: PHONE, people: PEOPLE })).success).toEqual(false);
    expect(saveWhatsAppGroupNickname).not.toHaveBeenCalled();
    expect(await run({ action: 'save_nickname', contactId: '1@g.us', people: PEOPLE })).toEqual({ success: true, group: 'Thursday football' });
    expect(saveWhatsAppGroupNickname).toHaveBeenCalledWith('1@g.us', PEOPLE);
  });

  it('should list and remove nicknames', async () => {
    vi.mocked(getWhatsAppGroupsWithNicknames).mockResolvedValue([{ ...GROUP, nicknames: [PEOPLE] }]);
    vi.mocked(removeWhatsAppGroupNickname).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect((await run({ action: 'list_nicknames' })).groups).toEqual([{ contactId: '1@g.us', name: 'Thursday football', nicknames: [PEOPLE] }]);
    expect((await run({ action: 'remove_nickname', people: PEOPLE })).success).toEqual(true);
    expect((await run({ action: 'remove_nickname', people: PEOPLE })).success).toEqual(false);
  });

  it('should show that a chat stopped transcription itself', async () => {
    vi.mocked(searchWhatsAppContacts).mockResolvedValue([{ _id: PHONE, savedName: 'Dana', transcribeVoice: false, transcriptionStoppedInChat: true, updatedAt: new Date() }]);
    expect((await run({ action: 'find_contact', query: 'dan' })).contacts).toEqual([{ contactId: PHONE, name: 'Dana', kind: 'person', phone: '+972501234567', transcriptionStoppedInChat: true }]);
  });

  it('should draft using the stored contact', async () => {
    vi.mocked(getWhatsAppContact).mockResolvedValue({ _id: PHONE, savedName: 'Dana', updatedAt: new Date() });
    const result = await run({ action: 'draft_message', contactId: PHONE, text: ' hi ' });
    expect(result).toEqual(expect.objectContaining({ success: true, to: 'Dana', draftId: expect.any(String) }));
    expect(createWhatsAppDraft).toHaveBeenCalledWith({ recipient: expect.objectContaining({ chatId: PHONE, name: 'Dana' }), text: 'hi' });
  });

  it('should draft to a phone number that is not a contact', async () => {
    vi.mocked(getWhatsAppContact).mockResolvedValue(null);
    expect(await run({ action: 'draft_message', phone: '0501234567', text: 'hi' })).toEqual(expect.objectContaining({ success: true, to: '+972501234567' }));
  });

  it.each([{ contactId: 'made-up', text: 'hi' }, { text: 'hi' }, { phone: '0501234567' }, { phone: '0501234567', text: 'x'.repeat(3501) }])('should reject invalid drafts', async (input) => {
    vi.mocked(getWhatsAppContact).mockResolvedValue(null);
    expect((await run({ action: 'draft_message', ...input })).success).toEqual(false);
    expect(createWhatsAppDraft).not.toHaveBeenCalled();
  });

  it('should show which contacts have suggestions on', async () => {
    vi.mocked(searchWhatsAppContacts).mockResolvedValue([{ _id: PHONE, savedName: 'Dana', suggestMessages: true, updatedAt: new Date() }]);
    expect((await run({ action: 'find_contact', query: 'dan' })).contacts).toEqual([{ contactId: PHONE, name: 'Dana', kind: 'person', phone: '+972501234567', suggestions: true }]);
  });

  it('should turn suggestions on only for a known contact and an explicit choice', async () => {
    vi.mocked(getWhatsAppContact).mockResolvedValue(null);
    expect((await run({ action: 'set_suggestions', contactId: 'x', enabled: true })).success).toEqual(false);
    vi.mocked(getWhatsAppContact).mockResolvedValue({ _id: PHONE, savedName: 'Dana', updatedAt: new Date() });
    expect((await run({ action: 'set_suggestions', contactId: PHONE })).success).toEqual(false);
    expect(setWhatsAppSuggestions).not.toHaveBeenCalled();
    expect(await run({ action: 'set_suggestions', contactId: PHONE, enabled: true })).toEqual({ success: true, name: 'Dana', suggestions: true });
    expect(setWhatsAppSuggestions).toHaveBeenCalledWith(PHONE, true);
  });

  it('should turn voice transcription on only for a known contact and an explicit choice', async () => {
    vi.mocked(getWhatsAppContact).mockResolvedValue(null);
    expect((await run({ action: 'set_voice_transcription', contactId: 'x', enabled: true })).success).toEqual(false);
    vi.mocked(getWhatsAppContact).mockResolvedValue({ _id: PHONE, savedName: 'Dana', updatedAt: new Date() });
    expect((await run({ action: 'set_voice_transcription', contactId: PHONE })).success).toEqual(false);
    expect(setWhatsAppVoiceTranscription).not.toHaveBeenCalled();
    expect(await run({ action: 'set_voice_transcription', contactId: PHONE, enabled: true })).toEqual({ success: true, name: 'Dana', voiceTranscription: true });
    expect(setWhatsAppVoiceTranscription).toHaveBeenCalledWith(PHONE, true);
  });

  it('should list and delete saved facts', async () => {
    const _id = new ObjectId();
    vi.mocked(getPersonFacts).mockResolvedValue([{ _id, chatId: PHONE, name: 'Dana', fact: 'אלרגיה לאגוזים', createdAt: new Date() }]);
    expect((await run({ action: 'list_facts', contactId: PHONE })).facts).toEqual([{ factId: _id.toHexString(), name: 'Dana', fact: 'אלרגיה לאגוזים' }]);
    expect((await run({ action: 'delete_fact' })).success).toEqual(false);
    vi.mocked(deletePersonFact).mockResolvedValue(true);
    expect((await run({ action: 'delete_fact', factId: _id.toHexString() })).success).toEqual(true);
  });

  it('should list recent chats with local times', async () => {
    const at = new Date('2026-12-14T18:30:00Z');
    vi.mocked(getRecentWhatsAppChats).mockResolvedValue([{ _id: PHONE, savedName: 'Dana', lastMessageAt: at, transcribeVoice: true, updatedAt: at }]);
    expect((await run({ action: 'recent_chats', kind: 'person', ownerWrote: true })).chats).toEqual([
      { contactId: PHONE, name: 'Dana', kind: 'person', phone: '+972501234567', lastMessageAt: '2026-12-14 20:30', voiceTranscription: true },
    ]);
    expect(getRecentWhatsAppChats).toHaveBeenCalledWith({ kind: 'person', ownerWrote: true, limit: 10 });
  });

  it('should list the chats with suggestions or voice transcription on', async () => {
    const now = new Date();
    vi.mocked(getWhatsAppChatsWithSettings).mockResolvedValue([
      { _id: PHONE, savedName: 'Dana', suggestMessages: true, transcribeVoice: true, updatedAt: now },
      { _id: '1@g.us', savedName: 'Family', suggestMessages: true, updatedAt: now },
    ]);
    expect((await run({ action: 'list_settings' })).chats).toEqual([
      { contactId: PHONE, name: 'Dana', kind: 'person', phone: '+972501234567', suggestions: true, voiceTranscription: true },
      { contactId: '1@g.us', name: 'Family', kind: 'group', suggestions: true },
    ]);
  });

  it('should search messages by text or chat, and say when there are more', async () => {
    const message = { chatId: PHONE, chatName: 'Dana', messageId: 'a', sender: 'Dana', fromOwner: false, sentAt: new Date('2026-12-14T18:30:00Z'), text: 'ארוחת ערב ב-8' };
    vi.mocked(searchWhatsAppMessages).mockResolvedValue([message, { ...message, fromOwner: true, sender: 'Me' }]);
    const found = await run({ action: 'search_messages', query: ' ארוחת ' });
    expect(searchWhatsAppMessages).toHaveBeenCalledWith({ query: 'ארוחת', contactId: undefined, limit: 51 });
    expect(found.messages[0]).toEqual({ chat: 'Dana', from: 'Dana', time: '2026-12-14 20:30', text: message.text });
    expect(found.messages[1].from).toEqual('user');
    expect(found.note).toBeUndefined();
    vi.mocked(searchWhatsAppMessages).mockResolvedValue(Array(51).fill(message));
    expect(await run({ action: 'search_messages', contactId: PHONE })).toMatchObject({ messages: { length: 50 }, note: expect.any(String) });
    expect((await run({ action: 'search_messages' })).success).toEqual(false);
  });
});
