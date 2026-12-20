import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { COMPETITION_IDS_MAP, getCompetitionTopPlayers } from '@services/scores-365';
import { competitionSchema } from './competition-schema';

const schema = z.object({
  competition: competitionSchema,
  stat: z.enum(['goals', 'assists']).describe('goals = top scorers, assists = top assisters'),
});

async function runner({ competition, stat }: z.infer<typeof schema>) {
  const topPlayers = await getCompetitionTopPlayers(COMPETITION_IDS_MAP[competition], stat);

  if (!topPlayers) {
    return `No ${stat} data available for ${competition}.`;
  }

  return {
    competition: topPlayers.competition.name,
    stat,
    players: topPlayers.players.map(({ rank, name, team, value, penalties }) => ({ rank, name, team, [stat]: value, penalties })),
  };
}

export const competitionTopPlayersTool = tool(runner, {
  name: 'competition_top_players',
  description: `Get the top scorers or top assisters (up to 20 players) of a football competition, in its current or most recent season. Use it, not web_search, for questions like "who is the top scorer in La Liga?". If the user asks about both goals and assists, call it once per stat.
Rules:
- Players with the same rank are level: if several share rank 1, name all of them.
- penalties is how many of the goals were penalties.
- When asked who leads, reply with the leader(s), team and number, plus the closest chasers in one line. Show up to 5 players for a list, unless the user asks for more.
- Write player and team names in the user's language.`,
  schema,
});
