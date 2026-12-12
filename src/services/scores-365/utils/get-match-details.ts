import { DEFAULT_TIMEZONE } from '@core/config';
import { getErrorMessage, Logger } from '@core/utils';
import type { ExpectedMatch, MatchDetails, Team } from '../interface';
import { APP_TYPE_ID, COUNTRY_ID, LANGUAGE_ID, SCORES_365_API_URL } from '../scores-365.config';
import { scores365Get } from './scores-365-get';

const logger = new Logger('Scores365');

export async function getMatchDetails(matchId: number): Promise<MatchDetails | null> {
  try {
    const queryParams = {
      appTypeId: `${APP_TYPE_ID}`,
      langId: `${LANGUAGE_ID}`,
      timezoneName: DEFAULT_TIMEZONE,
      gameId: matchId.toString(),
      userCountryId: `${COUNTRY_ID}`,
    };
    const matchRes = await scores365Get(`${SCORES_365_API_URL}/game?${new URLSearchParams(queryParams)}`);
    return parseExpectedMatch(matchRes.data?.game);
  } catch (err) {
    logger.warn(`Failed to fetch match ${matchId}: ${getErrorMessage(err)}`);
    return null;
  }
}

function parseExpectedMatch(match: ExpectedMatch): MatchDetails {
  const { id, startTime, statusText, gameTime, venue, stageName: stage, homeCompetitor, awayCompetitor, tvNetworks = [] } = match;
  const channel = tvNetworks[0]?.name;
  const pickTeamFields = ({ id, name, symbolicName, score, color }: Team): Team => ({ id, name, symbolicName, score, color });
  return {
    id,
    startTime,
    statusText,
    gameTime,
    stage,
    venue: venue?.name,
    homeCompetitor: pickTeamFields(homeCompetitor),
    awayCompetitor: pickTeamFields(awayCompetitor),
    ...(channel ? { channel } : {}),
  } as MatchDetails;
}
