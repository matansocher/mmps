import { auth, gmail, gmail_v1 } from '@googleapis/gmail';
import { env } from 'node:process';

// googleapis has its own HTTP client, so the global axios timeout does not apply
const REQUEST_TIMEOUT_MS = 30_000;

export async function getGmailClient(): Promise<gmail_v1.Gmail> {
  const { GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REDIRECT_URI, GMAIL_REFRESH_TOKEN } = env;

  if (!GMAIL_CLIENT_ID || !GMAIL_CLIENT_SECRET || !GMAIL_REFRESH_TOKEN) {
    throw new Error('Missing Google Auth environment variables.');
  }

  const oauth2Client = new auth.OAuth2(GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REDIRECT_URI || 'http://localhost:3000');
  oauth2Client.setCredentials({ refresh_token: GMAIL_REFRESH_TOKEN });
  return gmail({ version: 'v1', auth: oauth2Client, timeout: REQUEST_TIMEOUT_MS });
}
