import type { Express } from 'express';
import { registerCalendarEventsRoutes } from './calendar-events.api.controller';
import { calendarEventsAuthMiddleware } from './calendar-events.auth.middleware';
import { upsertCalendarEvents } from './mongo';

vi.mock('./mongo', () => ({ upsertCalendarEvents: vi.fn() }));

const EVENT = { googleEventId: 'abc', summary: 'Meeting', start: { dateTime: '2026-08-10T10:00:00+03:00' }, end: { dateTime: '2026-08-10T11:00:00+03:00' } };

describe('POST /api/calendar-events/sync', () => {
  const post = vi.fn();

  async function sync(body: unknown) {
    registerCalendarEventsRoutes({ post } as unknown as Express);
    const handler = post.mock.calls[0][2];
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));
    await handler({ body }, { status, json });
    return { status: status.mock.calls.flat()[0] ?? 200, body: json.mock.calls[0][0] };
  }

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(upsertCalendarEvents).mockResolvedValue({ inserted: 1, updated: 0, total: 1 });
  });

  it('should be protected by the shared secret middleware', async () => {
    await sync({ events: [EVENT] });

    expect(post.mock.calls[0].slice(0, 2)).toEqual(['/api/calendar-events/sync', calendarEventsAuthMiddleware]);
  });

  it('should store valid events and return the counts', async () => {
    expect(await sync({ events: [EVENT] })).toEqual({ status: 200, body: { success: true, data: { inserted: 1, updated: 0, total: 1 } } });
    expect(upsertCalendarEvents).toHaveBeenCalledWith([EVENT]);
  });

  test.each([
    { case: 'a missing body', body: undefined },
    { case: 'an empty batch', body: { events: [] } },
    { case: 'a batch over the limit', body: { events: Array.from({ length: 501 }, () => EVENT) } },
    { case: 'one event without an id', body: { events: [EVENT, { ...EVENT, googleEventId: undefined }] } },
  ])('should reject $case without storing anything', async ({ body }) => {
    const result = await sync(body);

    expect([result.status, result.body.success]).toEqual([400, false]);
    expect(upsertCalendarEvents).not.toHaveBeenCalled();
  });

  it('should not leak the failure reason when storing fails', async () => {
    vi.mocked(upsertCalendarEvents).mockRejectedValue(new Error('mongodb://user:pass@host refused'));

    expect(await sync({ events: [EVENT] })).toEqual({ status: 500, body: { success: false, error: 'Internal server error' } });
  });
});
