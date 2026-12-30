import { buildNbaBracket } from '@shared/nba';
import type { NbaTeamCode } from '@shared/nba';
import { PLAYOFFS_2026, STANDINGS_2026, toScoresGames } from '@shared/nba/playoffs-2026.fixture';
import type { SeriesResult } from '@shared/nba/playoffs-2026.fixture';
import { buildNbaBracketImage } from '../../tool-images';
import type { ImagePreview } from './types';

const IN_PROGRESS: readonly SeriesResult[] = [
  ['1st Round', 'OKC', 'PHX', 4, 0],
  ['1st Round', 'LAL', 'HOU', 3, 2],
  ['1st Round', 'SAS', 'POR', 4, 1],
  ['1st Round', 'DET', 'ORL', 2, 2],
];

const toolResults = (results: readonly SeriesResult[], team?: NbaTeamCode) => [{ toolName: 'nba', data: { bracket: buildNbaBracket(toScoresGames(results), STANDINGS_2026, 2026), playIn: [], team } }];

export const NBA_BRACKET_PREVIEWS: readonly ImagePreview[] = [
  { name: 'nba-bracket-en', render: () => buildNbaBracketImage(toolResults(PLAYOFFS_2026, 'LAL'), 'The Lakers lost 0-4 to the Thunder in the conference semifinals.') },
  { name: 'nba-bracket-he', render: () => buildNbaBracketImage(toolResults(IN_PROGRESS, 'LAL'), 'הלייקרס מובילים 3-2 על יוסטון.') },
];
