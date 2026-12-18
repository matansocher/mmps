import { createHash } from 'node:crypto';

const CODE_KEYWORDS = /\b(code|otp|passcode|password|verification|verify|pin)\b|קוד|סיסמה|סיסמא|אימות|הזדהות/i;
const CODE_DIGITS = /(?<!\d)\d{4,8}(?!\d)/;

// One-time codes never leave the server, so they are dropped before the AI check.
export function isOneTimeCode(body: string): boolean {
  return CODE_KEYWORDS.test(body) && CODE_DIGITS.test(body);
}

// The same text from the same sender within one minute is a retry of one SMS.
export function buildSmsHash(sender: string, body: string, receivedAt: Date): string {
  const minute = Math.floor(receivedAt.getTime() / 60_000);
  return createHash('sha256').update(`${sender.trim()}\n${body.trim()}\n${minute}`).digest('hex');
}
