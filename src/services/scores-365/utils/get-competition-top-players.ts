import type { CompetitionTopPlayer, CompetitionTopPlayers, ScoresStatsTable, TopPlayersStat } from '../interface';
import { SCORES_365_API_URL } from '../scores-365.config';
import { scoresQueryParams } from './query-params';
import { scores365Get } from './scores-365-get';

type StatsResponse = {
  readonly competitions?: readonly { readonly id: number; readonly name: string }[];
  readonly competitors?: readonly { readonly id: number; readonly name: string }[];
  // The API returns athletesStats either wrapped in `tables` or as a bare array, varying by competition and language.
  readonly stats?: { readonly athletesStats?: ScoresStatsTable[] | { readonly tables?: readonly ScoresStatsTable[] } };
};

const STAT_TYPE_IDS: Readonly<Record<TopPlayersStat, number>> = { goals: 1, assists: 2 };
const PENALTY_GOALS_TYPE_ID = 10;

function getTables(response: StatsResponse): readonly ScoresStatsTable[] {
  const athletesStats = response.stats?.athletesStats;
  return (Array.isArray(athletesStats) ? athletesStats : athletesStats?.tables) ?? [];
}

export async function getCompetitionTopPlayers(competitionId: number, stat: TopPlayersStat, langId?: number): Promise<CompetitionTopPlayers | null> {
  const { data } = await scores365Get<StatsResponse>(`${SCORES_365_API_URL}/stats/?${scoresQueryParams({ competitions: `${competitionId}` }, langId)}`);
  const competition = data?.competitions?.find(({ id }) => id === competitionId);
  // Table ids differ between competitions, so the table is identified by the type of its leading stat.
  const table = getTables(data ?? {}).find(({ rows }) => rows?.[0]?.stats[0]?.typeId === STAT_TYPE_IDS[stat]);
  if (!competition || !table) {
    return null;
  }

  const teamNames = new Map(data.competitors?.map(({ id, name }) => [id, name]));
  const values = table.rows.map(({ stats }) => Number(stats[0].value));
  const players = table.rows.map(({ entity, stats }, index): CompetitionTopPlayer => {
    const penalties = stats.find(({ typeId }) => typeId === PENALTY_GOALS_TYPE_ID)?.value;
    return {
      // The API leaves `position` at 0; players level on the stat share a rank.
      rank: values.indexOf(values[index]) + 1,
      id: entity.id,
      name: entity.name,
      teamId: entity.competitorId,
      team: teamNames.get(entity.competitorId),
      value: values[index],
      penalties: penalties === undefined ? undefined : Number(penalties),
    };
  });
  return { competition: { id: competition.id, name: competition.name }, stat, players };
}
