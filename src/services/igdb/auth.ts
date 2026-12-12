import { env } from 'node:process';
import { REQUEST_TIMEOUT_MS, TOKEN_SAFETY_WINDOW_MS, TWITCH_TOKEN_URL } from './constants';
import type { TwitchTokenResponse } from './types';

let cachedToken: { token: string; expiresAt: number } | null = null;

export function validateIgdbCredentials(): { readonly clientId: string; readonly clientSecret: string } {
  if (!env.IGDB_CLIENT_ID || !env.IGDB_CLIENT_SECRET) {
    throw new Error('IGDB_CLIENT_ID and IGDB_CLIENT_SECRET are not configured. Register an app at https://dev.twitch.tv/console/apps');
  }
  return { clientId: env.IGDB_CLIENT_ID, clientSecret: env.IGDB_CLIENT_SECRET };
}

export async function getAccessToken(): Promise<string> {
  const { clientId, clientSecret } = validateIgdbCredentials();

  if (cachedToken && cachedToken.expiresAt > Date.now()) {
    return cachedToken.token;
  }

  const url = new URL(TWITCH_TOKEN_URL);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('client_secret', clientSecret);
  url.searchParams.set('grant_type', 'client_credentials');

  const response = await fetch(url.toString(), { method: 'POST', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`Twitch token request failed: HTTP ${response.status} - ${body || '(empty body)'}`);
  }

  const data = JSON.parse(body) as TwitchTokenResponse;
  if (!data.access_token) {
    throw new Error('Twitch token response did not include an access token');
  }

  cachedToken = { token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 - TOKEN_SAFETY_WINDOW_MS };
  return cachedToken.token;
}

export function getIgdbHeaders(token: string): Record<string, string> {
  return {
    'Client-ID': validateIgdbCredentials().clientId,
    Authorization: `Bearer ${token}`,
    'Content-Type': 'text/plain',
  };
}
