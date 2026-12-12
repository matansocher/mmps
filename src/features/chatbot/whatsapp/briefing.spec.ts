import { describe, expect, it, vi } from 'vitest';
import type { WhatsAppDigestMessage } from '@services/whatsapp/types';
import { buildBriefing, transcriptChunks, type TranscriptPart } from './briefing';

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
      conversations: [{ chat: 'chat-1', summary: 'Discussed plans', actions: dates.map((localStart) => ({ title: 'Follow up', type: 'reminder', localStart, localEnd: null })) }],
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
    const pages = await buildBriefing('2026-06-01', [row({})], now, async () => ({ conversations: [{ chat: 'chat-1', summary, actions: [] }] }));
    expect(pages).toHaveLength(1);
    expect(pages[0].recaps?.every((p) => p.length < 4000)).toBe(true);
    expect(pages[0].recaps?.join('')).toBe(`Alice\n${summary}`);
  });
});
