import { getErrorMessage, Logger } from '@core/utils';
import { getGmailClient } from './auth';
import { decodeBase64Url, extractBody, flattenParts, stripHtml } from './parts';

const logger = new Logger('gmail');

type Email = {
  readonly id: string;
  readonly from: string;
  readonly subject: string;
  readonly snippet: string;
};

export type EmailAttachment = {
  readonly attachmentId: string;
  readonly filename: string;
  readonly mimeType: string;
  readonly size: number;
};

export type FullEmail = {
  readonly id: string;
  readonly from: string;
  readonly subject: string;
  readonly date: string;
  readonly snippet: string;
  readonly bodyText: string;
  readonly attachments: ReadonlyArray<EmailAttachment>;
};

type SendEmailOpts = {
  readonly recipient: string;
  readonly subject: string;
  readonly body: string;
};

export async function fetchUserEmails(q: string, maxResults: number): Promise<Email[]> {
  try {
    const gmail = await getGmailClient();
    const response = await gmail.users.messages.list({ userId: 'me', q, maxResults });
    const messages = response.data.messages || [];
    if (messages.length === 0) {
      logger.debug('No new unread emails');
      return [];
    }

    const cleanedEmails: Email[] = [];
    for (const message of messages) {
      const details = await gmail.users.messages.get({ userId: 'me', id: message.id as string });
      if (!details.data.id) continue;

      const subject = details.data.payload?.headers?.find((h) => h.name === 'Subject')?.value;
      const from = details.data.payload?.headers?.find((h) => h.name === 'From')?.value;

      cleanedEmails.push({
        id: details.data.id,
        from: from || 'Unknown Sender',
        subject: subject || 'No Subject',
        snippet: details.data.snippet || '',
      });
    }
    return cleanedEmails;
  } catch (err) {
    // Callers report the failure. Logging it as an error here too would alert twice.
    logger.warn(`Failed to fetch emails: ${getErrorMessage(err)}`);
    throw err;
  }
}

export async function trashEmail(messageId: string): Promise<string> {
  try {
    const gmail = await getGmailClient();
    const res = await gmail.users.messages.trash({ userId: 'me', id: messageId });
    if (!res.data.id) {
      throw new Error('Gmail returned no message ID; trash outcome is unknown');
    }
    return res.data.id;
  } catch (err) {
    logger.error(`Failed to trash email: ${getErrorMessage(err)}`);
    throw err;
  }
}

export async function markEmailAsRead(messageId: string): Promise<void> {
  const gmail = await getGmailClient();
  await gmail.users.messages.modify({ userId: 'me', id: messageId, requestBody: { removeLabelIds: ['UNREAD'] } });
}

export async function listMessageIds(q: string, maxResults: number): Promise<string[]> {
  const gmail = await getGmailClient();
  const response = await gmail.users.messages.list({ userId: 'me', q, maxResults });
  return (response.data.messages || []).map((m) => m.id as string).filter(Boolean);
}

export async function fetchEmailFull(messageId: string): Promise<FullEmail | null> {
  const gmail = await getGmailClient();
  const details = await gmail.users.messages.get({ userId: 'me', id: messageId, format: 'full' });
  const payload = details.data.payload;
  if (!payload) return null;

  const headers = payload.headers || [];
  const headerValue = (name: string) => headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value || '';
  const parts = flattenParts(payload);
  const { plain, html } = extractBody(parts);
  const bodyText = plain.trim() || stripHtml(html);

  const attachments: EmailAttachment[] = parts
    .filter((p) => p.filename && p.body?.attachmentId)
    .map((p) => ({
      attachmentId: p.body!.attachmentId as string,
      filename: p.filename as string,
      mimeType: p.mimeType || 'application/octet-stream',
      size: p.body?.size || 0,
    }));

  return {
    id: details.data.id as string,
    from: headerValue('From') || 'Unknown Sender',
    subject: headerValue('Subject') || 'No Subject',
    date: headerValue('Date'),
    snippet: details.data.snippet || '',
    bodyText,
    attachments,
  };
}

export async function downloadAttachment(messageId: string, attachmentId: string): Promise<Buffer> {
  const gmail = await getGmailClient();
  const res = await gmail.users.messages.attachments.get({ userId: 'me', messageId, id: attachmentId });
  return decodeBase64Url(res.data.data || '');
}

export async function sendEmail({ recipient, subject, body }: SendEmailOpts): Promise<string> {
  try {
    const gmail = await getGmailClient();
    const utf8Message = [`To: ${recipient}`, 'Content-Type: text/html; charset=utf-8', 'MIME-Version: 1.0', `Subject: ${subject}`, '', body].join('\r\n');
    const base64EncodedEmail = Buffer.from(utf8Message).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const res = await gmail.users.messages.send({ userId: 'me', requestBody: { raw: base64EncodedEmail } });
    if (!res.data.id) {
      throw new Error('Gmail returned no message ID; send outcome is unknown');
    }
    return res.data.id;
  } catch (err) {
    logger.error(`Failed to send email: ${getErrorMessage(err)}`);
    throw err;
  }
}
