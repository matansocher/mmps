import { env } from 'node:process';
import { z } from 'zod';

export const isProd = env.IS_PROD === 'true';

export const MMPS_BASE_URL = env.MMPS_BASE_URL || 'https://mmps-a9baabab2459.herokuapp.com';

export const MY_USER_ID = Number(env.MY_USER_ID);
export const WIFE_USER_ID = Number(env.WIFE_USER_ID);
export const MY_USER_NAME = env.MY_USER_NAME;

// The gmail tool calls this while it loads, so a missing or invalid value stops the server from starting. Errors never include the value.
export function getMyEmail(): string {
  const email = env.MY_EMAIL?.trim();
  if (!email) throw new Error('MY_EMAIL is not configured');
  if (!z.string().email().safeParse(email).success) throw new Error('MY_EMAIL is not a valid email address');
  return email;
}

export const DEFAULT_TIMEZONE = 'Asia/Jerusalem';

export const DAYS_OF_WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const LOCAL_FILES_PATH = './assets/downloads';
