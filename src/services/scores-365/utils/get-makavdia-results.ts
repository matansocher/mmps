import { DEFAULT_TIMEZONE } from '@core/config';
import type { MakavdiaApiResponse, MakavdiaGameResult, MakavdiaLastMatches } from '../interface';
import { APP_TYPE_ID, COUNTRY_ID, LANGUAGE_ID, SCORES_365_API_URL } from '../scores-365.config';
import { scores365Get } from './scores-365-get';

const LOOKBACK_MS = 24 * 60 * 60 * 1000;

export async function getMakavdiaResults(): Promise<MakavdiaLastMatches> {
  const queryParams = {
    appTypeId: `${APP_TYPE_ID}`,
    langId: `${LANGUAGE_ID}`,
    timezoneName: DEFAULT_TIMEZONE,
    userCountryId: `${COUNTRY_ID}`,
    athletes: `64366`,
    fullDetails: `true`,
    topBookmaker: `1`,
  };
  const result = await scores365Get<MakavdiaApiResponse>(`${SCORES_365_API_URL}/athletes?${new URLSearchParams(queryParams)}`);
  const lastMatches = result?.data?.athletes[0]?.lastMatches || { games: [], headers: [] };
  return { games: lastMatches.games, headers: lastMatches.headers };
}

// Early US games start before midnight in Israel, so the last 24 hours are checked instead of today's date.
export function findLatestMakavdiaGame(games: readonly MakavdiaGameResult[], now = new Date()): MakavdiaGameResult | undefined {
  const isRecent = ({ game }: MakavdiaGameResult) => {
    const age = now.getTime() - Date.parse(game.startTime);
    return age >= 0 && age < LOOKBACK_MS;
  };
  return games.filter(isRecent).sort((a, b) => Date.parse(b.game.startTime) - Date.parse(a.game.startTime))[0];
}
