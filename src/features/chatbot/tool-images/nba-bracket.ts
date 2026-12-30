import type { NbaPlayoffsToolResult } from '@shared/ai/tools';
import { detectLanguage } from '@shared/image-card';
import type { ToolResult } from '../types';
import { generateNbaBracketImage } from './nba-bracket-image';
import type { ToolImageBuilder } from './types';

const NBA_TOOL_NAME = 'nba';

// The nba tool also returns games and tables, which have no bracket and get no image.
export function selectNbaBracket(toolResults: readonly ToolResult[]): NbaPlayoffsToolResult | null {
  const result = [...toolResults].reverse().find(({ toolName, data }) => toolName === NBA_TOOL_NAME && data?.bracket);
  return result?.data ?? null;
}

export async function buildNbaBracketImage(toolResults: readonly ToolResult[], replyText: string): Promise<Buffer | null> {
  const result = selectNbaBracket(toolResults);
  if (!result) {
    return null;
  }
  return generateNbaBracketImage({ bracket: result.bracket, highlightedTeam: result.team, language: detectLanguage(replyText) });
}

export const NBA_BRACKET_IMAGE_BUILDER: ToolImageBuilder = {
  toolName: NBA_TOOL_NAME,
  fileName: 'nba-playoffs.png',
  build: buildNbaBracketImage,
};
