import type { Express } from 'express';
import { registerSmsRoutes, SMS_INCOMING_PATH, smsAuthMiddleware } from './sms.controller';

describe('POST /api/sms/incoming', () => {
  const post = vi.fn();
  const onSms = vi.fn();

  function send(body: unknown) {
    registerSmsRoutes({ post } as unknown as Express, onSms);
    const handler = post.mock.calls[0][2];
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));
    handler({ body }, { status, json });
    return { status: status.mock.calls.flat()[0], body: json.mock.calls[0][0] };
  }

  beforeEach(() => {
    vi.resetAllMocks();
    onSms.mockResolvedValue(undefined);
  });

  it('should be protected by the shared secret middleware', () => {
    send({ sender: 'Cheetah', body: 'Package arrived' });

    expect(post.mock.calls[0].slice(0, 2)).toEqual([SMS_INCOMING_PATH, smsAuthMiddleware]);
  });

  it('should accept the SMS and hand it over for processing', () => {
    const response = send({ sender: ' Cheetah ', body: 'Package arrived', receivedAt: '2026-12-18T10:00:00+02:00' });

    expect(response).toEqual({ status: 202, body: { success: true } });
    expect(onSms).toHaveBeenCalledWith({ sender: 'Cheetah', body: 'Package arrived', receivedAt: new Date('2026-12-18T08:00:00Z') });
  });

  it('should default the arrival time to now', () => {
    send({ sender: 'Cheetah', body: 'Package arrived' });

    expect(onSms.mock.calls[0][0].receivedAt).toBeInstanceOf(Date);
  });

  test.each([
    { case: 'no body', body: { sender: 'Cheetah' } },
    { case: 'an empty sender', body: { sender: ' ', body: 'Package arrived' } },
    { case: 'a malformed arrival time', body: { sender: 'Cheetah', body: 'Package arrived', receivedAt: 'yesterday' } },
  ])('should reject $case', ({ body }) => {
    expect(send(body).status).toEqual(400);
    expect(onSms).not.toHaveBeenCalled();
  });
});
