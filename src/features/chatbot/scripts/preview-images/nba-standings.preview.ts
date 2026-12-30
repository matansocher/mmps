import type { NbaStandingsRow } from '@shared/nba';
import { STANDINGS_2026 } from '@shared/nba/playoffs-2026.fixture';
import { buildNbaStandingsImage } from '../../tool-images';
import type { ImagePreview } from './types';

const PLAYOFFS_ZONE = { zone: 'Playoffs', zoneColor: '#F5CB25' };
const PLAY_IN_ZONE = { zone: 'Play-In', zoneColor: '#AB2CF5' };

const withRecords = (rows: readonly NbaStandingsRow[]): NbaStandingsRow[] =>
  rows.map((row, index) => ({
    ...row,
    wins: 60 - index * 3,
    losses: 22 + index * 3,
    pct: ((60 - index * 3) / 82).toFixed(3).slice(1),
    gamesBehind: index === 0 ? '-' : `${index * 3}`,
    last10: `${Math.max(9 - index, 1)}-${Math.min(1 + index, 9)}`,
    streak: index % 3 === 0 ? 'W3' : 'L1',
    ...(index < 6 ? PLAYOFFS_ZONE : PLAY_IN_ZONE),
  }));

const East = withRecords(STANDINGS_2026.East);
const West = withRecords(STANDINGS_2026.West);

export const NBA_STANDINGS_PREVIEWS: readonly ImagePreview[] = [
  { name: 'nba-standings-he', render: () => buildNbaStandingsImage([{ toolName: 'nba', data: { standings: { East, West } } }], 'דטרויט מובילה במזרח ואוקלהומה במערב.') },
  { name: 'nba-standings-en', render: () => buildNbaStandingsImage([{ toolName: 'nba', data: { standings: { West }, team: West[3] } }], 'The Lakers are 4th in the West.') },
];
