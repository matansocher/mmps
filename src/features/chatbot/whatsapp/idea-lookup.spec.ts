import { describe, expect, it, vi } from 'vitest';
import { IDEA_TOOLS, readOnlyMiddleware } from './idea-lookup';

describe('idea lookup limits', () => {
  const call = async (name: string, args: Record<string, unknown>) => {
    const handler = vi.fn();
    const wrap = readOnlyMiddleware.wrapToolCall as unknown as (request: unknown, handler: unknown) => Promise<unknown>;
    await wrap({ toolCall: { name, args, id: '1' } }, handler);
    return handler.mock.calls.length > 0;
  };

  it('should have no tool that reads private data or opens links', () => {
    const names = IDEA_TOOLS.map(({ name }) => name);
    for (const name of ['gmail', 'calendar', 'memory', 'contacts', 'whatsapp', 'browse_url', 'github', 'smart_reminders']) expect(names).not.toContain(name);
    expect(names).toEqual(expect.arrayContaining(['weather', 'israel_rail', 'light_rail', 'google_places', 'spotify', 'spotify_podcast', 'game_releases', 'game_scores', 'web_search']));
  });

  it('should allow lookups and block every action that changes something', async () => {
    expect(await call('spotify', { action: 'search_track' })).toBe(true);
    expect(await call('weather', {})).toBe(true);
    expect(await call('spotify', { action: 'add_to_playlist' })).toBe(false);
    expect(await call('game_releases', { action: 'follow' })).toBe(false);
    expect(await call('gmail', { action: 'send' })).toBe(false);
  });
});
