import { format } from 'date-fns';
import { DEFAULT_TIMEZONE } from '@core/config';
import type { ScoresGame } from '../interface';
import { APP_TYPE_ID, COUNTRY_ID, ENGLISH_LANGUAGE_ID, SCORES_365_API_URL } from '../scores-365.config';
import { scores365Get } from './scores-365-get';

export type GetGamesByDateOptions = {
  readonly date: Date;
  // Last day of the range, defaults to `date`. 365 returns no games at all for ranges of several months.
  readonly endDate?: Date;
  readonly competitionIds?: readonly number[];
  readonly competitorIds?: readonly number[];
  readonly langId?: number;
};

export async function getGamesByDate({ date, endDate = date, competitionIds = [], competitorIds = [], langId = ENGLISH_LANGUAGE_ID }: GetGamesByDateOptions): Promise<ScoresGame[]> {
  if (!competitionIds.length && !competitorIds.length) return [];
  const queryParams = {
    appTypeId: `${APP_TYPE_ID}`,
    langId: `${langId}`,
    timezoneName: DEFAULT_TIMEZONE,
    userCountryId: `${COUNTRY_ID}`,
    // Format: "DD/MM/YYYY"
    startDate: format(date, 'dd/MM/yyyy'),
    endDate: format(endDate, 'dd/MM/yyyy'),
    showOdds: 'false',
    ...(competitionIds.length ? { competitions: competitionIds.join(',') } : {}),
    ...(competitorIds.length ? { competitors: competitorIds.join(',') } : {}),
  };
  const res = await scores365Get<{ games?: ScoresGame[] }>(`${SCORES_365_API_URL}/games/?${new URLSearchParams(queryParams)}`);
  return res.data?.games ?? [];
}
