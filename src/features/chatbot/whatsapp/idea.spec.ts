import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getResponse } from '@services/openai';
import { findIdea } from './idea';
import { getDislikedIdeas } from './idea.repository';

vi.mock('@services/openai', () => ({ getResponse: vi.fn() }));
vi.mock('./idea.repository', () => ({ getDislikedIdeas: vi.fn() }));

const chats = [
  { contactId: '5@s.whatsapp.net', name: 'Dana', summary: 'a' },
  { contactId: '1@g.us', name: 'Friends', summary: 'b' },
];
const page = { text: '', actions: [], messages: [{ contactId: 'x', name: 'Yossi', about: 'קובץ', text: 't' }] };
const answer = (idea: unknown) => vi.mocked(getResponse).mockResolvedValue({ id: 'r', result: { idea } });
const find = async () => findIdea(chats, page, [], new Date('2026-12-14T00:05:00+02:00'));
const idea = { chat: 'chat-2', reason: ' לא מצאתם\nמועד ', kind: 'message', request: 'יום חמישי?' };

describe('findIdea()', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getDislikedIdeas).mockResolvedValue(['שירים']);
  });

  it('should tie the idea to its chat and tell the model what to avoid', async () => {
    answer(idea);
    expect(await find()).toEqual({ contactId: '1@g.us', name: 'Friends', reason: 'לא מצאתם מועד', kind: 'message', request: 'יום חמישי?' });
    expect(JSON.parse(String(vi.mocked(getResponse).mock.calls[0][0].input))).toMatchObject({ dislikedIdeas: ['שירים'], alreadySuggested: ['Yossi: קובץ'] });
  });

  it.each([null, { ...idea, chat: 'chat-9' }, { ...idea, reason: ' ' }, { ...idea, kind: 'lookup', request: 'x'.repeat(301) }])('should return nothing for %o', async (value) => {
    answer(value);
    expect(await find()).toBeUndefined();
  });

  it('should never fail the digest', async () => {
    vi.mocked(getResponse).mockRejectedValue(new Error('down'));
    expect(await find()).toBeUndefined();
  });
});
