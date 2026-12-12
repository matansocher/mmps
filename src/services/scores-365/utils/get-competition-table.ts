import { DEFAULT_TIMEZONE } from '@core/config';
import type { Competition, CompetitionTableDetails, CompetitionTableZone, ScoresStandings } from '../interface';
import { APP_TYPE_ID, COMPETITIONS, COUNTRY_ID, LANGUAGE_ID, SCORES_365_API_URL } from '../scores-365.config';
import { scores365Get } from './scores-365-get';

type StandingsResponse = {
  readonly competitions?: readonly Competition[];
  readonly standings?: readonly ScoresStandings[];
};

export async function getCompetitionTable(competitionId: number): Promise<CompetitionTableDetails | undefined> {
  const queryParams = {
    appTypeId: `${APP_TYPE_ID}`,
    competitions: competitionId.toString(),
    langId: `${LANGUAGE_ID}`,
    timezoneName: DEFAULT_TIMEZONE,
    userCountryId: `${COUNTRY_ID}`,
    live: 'false',
    withSeasonsFilter: 'false',
  };
  const result = await scores365Get<StandingsResponse>(`${SCORES_365_API_URL}/standings?${new URLSearchParams(queryParams)}`);
  const relevantCompetitionData = result.data?.competitions?.find((c) => c.id === competitionId);
  const relevantCompetitionTableData = result.data?.standings?.find((c) => c.competitionId === competitionId);
  if (!relevantCompetitionData || !relevantCompetitionTableData) {
    return undefined;
  }
  const zones = new Map<number, CompetitionTableZone>((relevantCompetitionTableData.destinations ?? []).map(({ num, name, color }) => [num, { name: name?.trim(), color }]));
  const competitionTable = relevantCompetitionTableData.rows.map(({ competitor, points, gamePlayed, position, gamesWon, gamesEven, gamesLost, for: goalsFor, against, destinationNum }) => ({
    competitor: { id: competitor.id, name: competitor.name },
    points,
    gamesPlayed: gamePlayed,
    position,
    gamesWon,
    gamesDrawn: gamesEven,
    gamesLost,
    goalsFor,
    goalsAgainst: against,
    zone: destinationNum === undefined ? undefined : zones.get(destinationNum),
  }));
  const competitionRawDetails = COMPETITIONS.find((c) => c.id === competitionId);
  const competition = { id: relevantCompetitionData.id, name: relevantCompetitionData.name, icon: competitionRawDetails?.icon };
  return { competition, competitionTable };
}
