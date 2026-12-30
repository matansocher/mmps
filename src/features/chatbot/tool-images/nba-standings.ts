import type { NbaStandingsToolResult } from '@shared/ai/tools';
import { detectLanguage } from '@shared/image-card';
import type { ToolResult } from '../types';
import { generateNbaStandingsImage } from './nba-standings-image';
import type { ToolImageBuilder } from './types';

const NBA_TOOL_NAME = 'nba';

// Merges every standings call of the turn, so asking for each conference separately still gives one image.
export function selectNbaStandings(toolResults: readonly ToolResult[]): NbaStandingsToolResult | null {
  const results: NbaStandingsToolResult[] = toolResults.filter(({ toolName, data }) => toolName === NBA_TOOL_NAME && data?.standings).map(({ data }) => data);
  if (!results.length) return null;
  const standings = Object.assign({}, ...results.map((result) => result.standings));
  const team = [...results].reverse().find((result) => result.team)?.team;
  return { standings, ...(team ? { team } : {}) };
}

export async function buildNbaStandingsImage(toolResults: readonly ToolResult[], replyText: string): Promise<Buffer | null> {
  const result = selectNbaStandings(toolResults);
  if (!result?.standings.East?.length && !result?.standings.West?.length) {
    return null;
  }
  return generateNbaStandingsImage({ standings: result.standings, highlightedTeam: result.team?.code, language: detectLanguage(replyText) });
}

export const NBA_STANDINGS_IMAGE_BUILDER: ToolImageBuilder = {
  toolName: NBA_TOOL_NAME,
  fileName: 'nba-standings.png',
  build: buildNbaStandingsImage,
};
