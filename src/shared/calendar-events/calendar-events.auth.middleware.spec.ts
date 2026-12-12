import type { Request, Response } from 'express';
import { calendarEventsAuthMiddleware } from './calendar-events.auth.middleware';

const SECRET = 'test-secret';

function authenticate(headers: Record<string, string | undefined>) {
  const next = vi.fn();
  const json = vi.fn();
  const status = vi.fn(() => ({ json }));
  const req = { header: (name: string) => headers[name] } as unknown as Request;
  calendarEventsAuthMiddleware(req, { status } as unknown as Response, next);
  return { next, status };
}

describe('calendarEventsAuthMiddleware()', () => {
  beforeEach(() => {
    vi.stubEnv('CALENDAR_SYNC_SECRET', SECRET);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test.each([
    { case: 'a bearer token', headers: { authorization: `Bearer ${SECRET}` } },
    { case: 'an api key', headers: { 'x-api-key': SECRET } },
  ])('should accept the secret sent as $case', ({ headers }) => {
    const { next, status } = authenticate(headers);

    expect(next).toHaveBeenCalledTimes(1);
    expect(status).not.toHaveBeenCalled();
  });

  test.each<{ case: string; headers: Record<string, string | undefined> }>([
    { case: 'no credentials', headers: {} },
    { case: 'an empty bearer token', headers: { authorization: 'Bearer ' } },
    { case: 'a wrong secret of the same length', headers: { authorization: 'Bearer test-secreX' } },
    { case: 'a prefix of the secret', headers: { authorization: 'Bearer test' } },
    { case: 'another authorization scheme', headers: { authorization: `Basic ${SECRET}` } },
  ])('should reject $case', ({ headers }) => {
    const { next, status } = authenticate(headers);

    expect(next).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(401);
  });

  it('should refuse every request when the secret is not configured', () => {
    vi.stubEnv('CALENDAR_SYNC_SECRET', '');

    const { next, status } = authenticate({ authorization: 'Bearer ' });

    expect(next).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(500);
  });
});
