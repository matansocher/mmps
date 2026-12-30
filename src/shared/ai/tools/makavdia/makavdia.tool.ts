import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { findLatestMakavdiaGame, getMakavdiaResults } from '@services/scores-365';

const schema = z.object({});

async function runner() {
  const makavdiaResults = await getMakavdiaResults();
  const latestGame = findLatestMakavdiaGame(makavdiaResults.games);
  return latestGame ? JSON.stringify(latestGame, null, 2) : 'לא היה משחק ביממה האחרונה';
}

export const makavdiaTool = tool(runner, {
  name: 'makavdia',
  description:
    'Get the latest NBA game for Deni Avdija from the last 24 hours, including teams, score, and available player statistics. Returns a no-game message if there was no game in that time. Only for how Deni himself played; for the Portland Trail Blazers or any other NBA team, results, standings or playoffs use the nba tool.',
  schema,
});
