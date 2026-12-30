import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { getDateString } from '@core/utils';
import { findLatestMakavdiaGame, getMakavdiaResults } from '@services/scores-365';

const schema = z.object({});

async function runner() {
  const date = getDateString();
  const makavdiaResults = await getMakavdiaResults();
  const todayGame = findLatestMakavdiaGame(makavdiaResults.games, date);
  return todayGame ? JSON.stringify(todayGame, null, 2) : 'לא היה משחק היום';
}

export const makavdiaTool = tool(runner, {
  name: 'makavdia',
  description:
    'Get the latest NBA game for Deni Avdija today (Asia/Jerusalem), including teams, score, and available player statistics. Returns a no-game message if there is no game today. Only for how Deni himself played; for the Portland Trail Blazers or any other NBA team, results, standings or playoffs use the nba tool.',
  schema,
});
