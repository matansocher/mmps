import { DEFAULT_TIMEZONE } from '@core/config';
import { getDateString } from '@core/utils';
import type { MakavdiaApiResponse, MakavdiaGameResult, MakavdiaLastMatches } from '../interface';
import { APP_TYPE_ID, COUNTRY_ID, LANGUAGE_ID, SCORES_365_API_URL } from '../scores-365.config';
import { scores365Get } from './scores-365-get';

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

export function findLatestMakavdiaGame(games: readonly MakavdiaGameResult[], date: string): MakavdiaGameResult | undefined {
  return games.filter(({ game }) => getDateString(new Date(game.startTime)) === date).sort((a, b) => Date.parse(b.game.startTime) - Date.parse(a.game.startTime))[0];
}
