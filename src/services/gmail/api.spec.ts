import type { gmail_v1 } from '@googleapis/gmail';
import { fetchEmailFull, fetchUserEmails } from './api';
import { getGmailClient } from './auth';

vi.mock('./auth', () => ({ getGmailClient: vi.fn() }));

const list = vi.fn();
const get = vi.fn();
const encode = (text: string) => Buffer.from(text).toString('base64url');

describe('gmail api', () => {
  beforeEach(() => {
    list.mockReset();
    get.mockReset();
    vi.mocked(getGmailClient).mockResolvedValue({ users: { messages: { list, get } } } as unknown as gmail_v1.Gmail);
  });

  describe('fetchUserEmails()', () => {
    it('should map headers and fall back when they are missing', async () => {
      list.mockResolvedValue({ data: { messages: [{ id: 'a' }, { id: 'b' }] } });
      get.mockResolvedValueOnce({
        data: {
          id: 'a',
          snippet: 'hi',
          payload: {
            headers: [
              { name: 'Subject', value: 'Hello' },
              { name: 'From', value: 'sender@example.com' },
            ],
          },
        },
      });
      get.mockResolvedValueOnce({ data: { id: 'b' } });

      expect(await fetchUserEmails('is:unread', 10)).toEqual([
        { id: 'a', from: 'sender@example.com', subject: 'Hello', snippet: 'hi' },
        { id: 'b', from: 'Unknown Sender', subject: 'No Subject', snippet: '' },
      ]);
    });

    it('should return an empty list when nothing matches', async () => {
      list.mockResolvedValue({ data: {} });

      expect(await fetchUserEmails('is:unread', 10)).toEqual([]);
    });

    it('should throw when Gmail fails, so it is not mistaken for an empty inbox', async () => {
      list.mockRejectedValue(new Error('invalid_grant'));

      await expect(fetchUserEmails('is:unread', 10)).rejects.toThrow('invalid_grant');
    });
  });

  describe('fetchEmailFull()', () => {
    const htmlPart = { mimeType: 'text/html', body: { data: encode('<style>p{}</style><p>html &amp; body</p>') } };
    const headers = [{ name: 'subject', value: 'Hello' }];

    it('should prefer the plain text part and list attachments', async () => {
      const plainPart = { mimeType: 'text/plain', body: { data: encode('שלום plain') } };
      const attachment = { mimeType: 'application/pdf', filename: 'a.pdf', body: { attachmentId: 'att', size: 5 } };
      get.mockResolvedValue({ data: { id: 'a', payload: { headers, parts: [{ mimeType: 'multipart/alternative', parts: [plainPart, htmlPart] }, attachment] } } });

      expect(await fetchEmailFull('a')).toMatchObject({
        subject: 'Hello',
        from: 'Unknown Sender',
        bodyText: 'שלום plain',
        attachments: [{ attachmentId: 'att', filename: 'a.pdf', mimeType: 'application/pdf', size: 5 }],
      });
    });

    it('should fall back to the stripped HTML body', async () => {
      get.mockResolvedValue({ data: { id: 'a', payload: { headers, parts: [htmlPart] } } });

      expect((await fetchEmailFull('a'))?.bodyText).toEqual('html & body');
    });
  });
});
