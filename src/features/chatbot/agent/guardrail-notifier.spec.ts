import { describe, expect, it, vi } from 'vitest';
import { createGuardrailNotifier, formatGuardrailEvent } from './guardrail-notifier';

describe('createGuardrailNotifier()', () => {
  it('should send the formatted event once within the dedupe window', () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const notify = createGuardrailNotifier(send);
    const event = { kind: 'action_blocked', tool: 'gmail', action: 'send', sources: ['browse_url'] } as const;

    notify(event);
    notify(event);
    notify({ ...event, action: 'delete' });

    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenNthCalledWith(1, formatGuardrailEvent(event));
  });

  it('should send again after the dedupe window', () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const notify = createGuardrailNotifier(send, { dedupeWindowMs: 0 });

    notify({ kind: 'credit_card_input' });
    notify({ kind: 'credit_card_input' });

    expect(send).toHaveBeenCalledTimes(2);
  });

  it('should never throw when sending fails', async () => {
    const rejecting = createGuardrailNotifier(vi.fn().mockRejectedValue(new Error('telegram down')));
    const throwing = createGuardrailNotifier(() => {
      throw new Error('sync failure');
    });

    expect(() => rejecting({ kind: 'credit_card_input' })).not.toThrow();
    expect(() => throwing({ kind: 'credit_card_input' })).not.toThrow();
    await new Promise((resolve) => setImmediate(resolve));
  });
});

describe('formatGuardrailEvent()', () => {
  it('should not put an address in the blocked-address alert', () => {
    expect(formatGuardrailEvent({ kind: 'url_blocked' })).not.toMatch(/https?:|www\./);
  });

  it('should name the blocked action and the untrusted sources', () => {
    expect(formatGuardrailEvent({ kind: 'action_blocked', tool: 'github', action: 'merge_pr', sources: ['web_search', 'browse_url'] })).toContain(
      'blocked github.merge_pr because untrusted content (web_search, browse_url)',
    );
  });
});
