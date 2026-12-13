import { describe, expect, it, vi } from 'vitest';
import type { WhatsAppDigestMessage } from '@services/whatsapp/types';
import { buildBriefing, earlierTranscripts, transcriptChunks, type TranscriptPart } from './briefing';

const now = new Date('2026-06-01T22:05Z');
const row = (overrides: Partial<WhatsAppDigestMessage>): WhatsAppDigestMessage => ({
  chatId: 'private',
  chatName: 'Alice',
  sender: 'Alice',
  fromOwner: false,
  sentAt: new Date('2026-06-01T13:05Z'),
  text: 'Hello',
  messageId: 'a',
  ...overrides,
});

describe('WhatsApp briefing', () => {
  it('combines all chats in one model call, preserving local times, participants, media flags and owner direction', async () => {
    const future = { type: 'calendar' as const, title: 'ביקור', localStart: '2026-06-02T15:00', localEnd: null };
    const generate = vi.fn(async (_day: string, chats: readonly TranscriptPart[]) => ({
      conversations: chats.map(({ chat, name }) => ({
        chat,
        summary: `סיכום ${name}`,
        actions: name === 'Family' ? [future, { ...future, localStart: '2026-06-01T12:00' }] : [],
        message: null,
        facts: [],
        followUp: null,
      })),
    }));
    const pages = await buildBriefing(
      '2026-06-01',
      [row({}), row({ fromOwner: true, sender: 'Me', text: 'Hi' }), row({ chatId: 'group', chatName: 'Family', sender: 'Bob', text: '[image not processed]' })],
      now,
      generate,
    );
    expect(generate).toHaveBeenCalledTimes(1);
    const transcript = generate.mock.calls[0][1].map((c) => c.transcript).join('\n');
    expect(transcript).toContain('[16:05 +03:00] owner (Me): Hi');
    expect(transcript).toContain('participant (Bob): [image not processed]');
    expect(pages).toHaveLength(1);
    expect(pages[0].recaps?.join('\n')).toContain('Family · כולל מדיה שלא נותחה');
    expect(pages[0].recaps?.join('\n')).toContain('סיכום Alice');
    expect(pages[0].actions).toEqual([{ ...future, source: 'Family' }]);
  });

  it('never silently discards a conversation omitted by the model', async () => {
    await expect(buildBriefing('2026-06-01', [row({})], now, async () => ({ conversations: [] }))).rejects.toThrow('Incomplete');
  });

  it('keeps unscheduled follow-ups and date-only commitments without manufacturing a time', async () => {
    const dates = [null, '2026-06-02', '2026-06-01', '2026-02-31', 'not a date'];
    const [page] = await buildBriefing('2026-06-01', [row({})], now, async () => ({
      conversations: [
        {
          chat: 'chat-1',
          summary: 'Discussed plans',
          actions: dates.map((localStart) => ({ title: 'Follow up', type: 'reminder', localStart, localEnd: null })),
          message: null,
          facts: [],
          followUp: null,
        },
      ],
    }));
    expect(page.actions.map((action) => action.localStart)).toEqual(['2026-06-02', null]);
  });

  it('preserves an oversized Unicode message and paginates long summaries without truncation', async () => {
    const body = '🙂أב"\\'.repeat(200);
    const batches = [...transcriptChunks([row({ text: body })], 180)];
    expect(batches.every((batch) => JSON.stringify(batch).length <= 180)).toBe(true);
    const parts = batches.flat();
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.map((p) => p.transcript.split('): ')[1].trimEnd()).join('')).toBe(body);
    const summary = 'אבג🙂'.repeat(2000);
    const pages = await buildBriefing('2026-06-01', [row({})], now, async () => ({ conversations: [{ chat: 'chat-1', summary, actions: [], message: null, facts: [], followUp: null }] }));
    expect(pages).toHaveLength(1);
    expect(pages[0].recaps?.every((p) => p.length < 4000)).toBe(true);
    expect(pages[0].recaps?.join('')).toBe(`Alice\n${summary}`);
  });

  it('ties a suggested message to the right person and passes the calendar to the model', async () => {
    const calendar = [{ title: 'Dentist', start: '2026-06-03 10:00' }];
    const generate = vi.fn(async (_day: string, chats: readonly TranscriptPart[]) => ({
      conversations: chats.map(({ chat, name }) => ({ chat, summary: 'x', actions: [], message: name === 'Bob' ? { about: 'הבטחת לשלוח', text: ' הנה הקובץ ' } : null, facts: [], followUp: null })),
    }));
    const rows = [row({}), row({ chatId: '9@lid', contactId: '5@s.whatsapp.net', chatName: 'Bob' })];
    const [page] = await buildBriefing('2026-06-01', rows, now, generate, calendar);
    expect(page.messages).toEqual([{ contactId: '5@s.whatsapp.net', name: 'Bob', about: 'הבטחת לשלוח', text: 'הנה הקובץ' }]);
    expect(generate).toHaveBeenCalledWith('2026-06-01', expect.anything(), now, calendar);
  });

  it('offers a follow-up only for an upcoming day in a private chat', async () => {
    const build = async (date: string, chatId = 'private') => {
      const conversations = [{ chat: 'chat-1', summary: 'x', actions: [], message: null, facts: [], followUp: { event: 'ראיון עבודה', date } }];
      const [page] = await buildBriefing('2026-06-01', [row({ chatId })], now, async () => ({ conversations }));
      return page.followUps;
    };
    expect(await build('2026-06-03')).toEqual([{ contactId: 'private', name: 'Alice', event: 'ראיון עבודה', date: '2026-06-03' }]);
    expect(await Promise.all([build('2026-06-01'), build('2026-02-31'), build('2026-06-03T10:00'), build('2026-06-03', '1@g.us')])).toEqual([[], [], [], []]);
  });

  it('gives each chat the end of its own earlier messages, separate from the new ones', async () => {
    const generate = vi.fn(async (_day: string, chats: readonly TranscriptPart[]) => ({
      conversations: chats.map(({ chat }) => ({ chat, summary: 'x', actions: [], message: null, facts: [], followUp: null })),
    }));
    const old = Array.from({ length: 10 }, (_, index) => row({ text: `${index} ${'x'.repeat(400)}`, sentAt: new Date(Date.parse('2026-06-01T06:00Z') + index * 60_000) }));
    const earlier = earlierTranscripts([...old, row({ text: 'Dinner tomorrow at 20:00?', sentAt: new Date('2026-06-01T08:50Z') })]);
    await buildBriefing('2026-06-01', [row({ text: 'Yes' }), row({ chatId: 'other', chatName: 'Bob' })], now, generate, [], new Map(), earlier);
    const parts = generate.mock.calls[0][1];
    const alice = parts.find(({ name }) => name === 'Alice');
    expect(alice?.transcript).not.toContain('Dinner');
    expect(alice?.earlierMessages).toMatch(/Dinner tomorrow at 20:00\?\n$/);
    expect(alice?.earlierMessages?.length).toBeLessThanOrEqual(2000);
    expect(parts.find(({ name }) => name === 'Bob')).not.toHaveProperty('earlierMessages');
  });

  it('offers new facts about people, but not known ones or facts from groups', async () => {
    const generate = vi.fn(async (_day: string, chats: readonly TranscriptPart[]) => ({
      conversations: chats.map(({ chat }) => ({ chat, summary: 'x', actions: [], message: null, facts: ['אלרגיה לאגוזים', ' בן בשם אדם '], followUp: null })),
    }));
    const [page] = await buildBriefing('2026-06-01', [row({}), row({ chatId: '1@g.us' })], now, generate, [], new Map([['private', ['אלרגיה לאגוזים']]]));
    expect(page.facts).toEqual([{ contactId: 'private', name: 'Alice', fact: 'בן בשם אדם' }]);
    expect(generate.mock.calls[0][1].find(({ name, knownFacts }) => name === 'Alice' && knownFacts)?.knownFacts).toEqual(['אלרגיה לאגוזים']);
  });
});
