import { auth, calendar as createCalendar } from '@googleapis/calendar';
import { env } from 'node:process';

// googleapis has its own HTTP client, so the global axios timeout does not apply
const REQUEST_TIMEOUT_MS = 30_000;

let calendar: any = null;

// OAuth (acting as the calendar owner) is required to invite attendees; service accounts can't on personal calendars
function createAuth() {
  const { GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REDIRECT_URI, GOOGLE_CALENDAR_REFRESH_TOKEN } = env;
  if (GMAIL_CLIENT_ID && GMAIL_CLIENT_SECRET && GOOGLE_CALENDAR_REFRESH_TOKEN) {
    const oauth = new auth.OAuth2(GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REDIRECT_URI || 'http://localhost:3000');
    oauth.setCredentials({ refresh_token: GOOGLE_CALENDAR_REFRESH_TOKEN });
    return oauth;
  }
  if (!env.GOOGLE_CALENDAR_PRIVATE_KEY) {
    throw new Error('GOOGLE_CALENDAR_PRIVATE_KEY is not configured');
  }
  return new auth.JWT({
    email: env.GOOGLE_CALENDAR_CLIENT_EMAIL,
    key: env.GOOGLE_CALENDAR_PRIVATE_KEY.replace(/\\n/g, '\n'),
    scopes: ['https://www.googleapis.com/auth/calendar'],
  });
}

export function provideCalendar() {
  if (calendar) {
    return calendar;
  }
  calendar = createCalendar({ version: 'v3', auth: createAuth(), timeout: REQUEST_TIMEOUT_MS });
  return calendar;
}
