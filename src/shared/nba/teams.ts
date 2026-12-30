export type NbaConference = 'East' | 'West';

export type NbaTeam = {
  readonly id: number; // 365Scores competitor id
  readonly name: string;
  readonly conference: NbaConference;
};

export const NBA_TEAMS = {
  ATL: { id: 1307, name: 'Atlanta Hawks', conference: 'East' },
  BOS: { id: 1300, name: 'Boston Celtics', conference: 'East' },
  BKN: { id: 1308, name: 'Brooklyn Nets', conference: 'East' },
  CHA: { id: 1311, name: 'Charlotte Hornets', conference: 'East' },
  CHI: { id: 1310, name: 'Chicago Bulls', conference: 'East' },
  CLE: { id: 1303, name: 'Cleveland Cavaliers', conference: 'East' },
  DET: { id: 1301, name: 'Detroit Pistons', conference: 'East' },
  IND: { id: 1309, name: 'Indiana Pacers', conference: 'East' },
  MIA: { id: 1314, name: 'Miami Heat', conference: 'East' },
  MIL: { id: 1312, name: 'Milwaukee Bucks', conference: 'East' },
  NYK: { id: 1313, name: 'New York Knicks', conference: 'East' },
  ORL: { id: 1302, name: 'Orlando Magic', conference: 'East' },
  PHI: { id: 1306, name: 'Philadelphia 76ers', conference: 'East' },
  TOR: { id: 1305, name: 'Toronto Raptors', conference: 'East' },
  WAS: { id: 1304, name: 'Washington Wizards', conference: 'East' },
  DAL: { id: 1321, name: 'Dallas Mavericks', conference: 'West' },
  DEN: { id: 1323, name: 'Denver Nuggets', conference: 'West' },
  GSW: { id: 1322, name: 'Golden State Warriors', conference: 'West' },
  HOU: { id: 1319, name: 'Houston Rockets', conference: 'West' },
  LAC: { id: 1326, name: 'Los Angeles Clippers', conference: 'West' },
  LAL: { id: 1317, name: 'Los Angeles Lakers', conference: 'West' },
  MEM: { id: 1327, name: 'Memphis Grizzlies', conference: 'West' },
  MIN: { id: 1328, name: 'Minnesota Timberwolves', conference: 'West' },
  NOP: { id: 1315, name: 'New Orleans Pelicans', conference: 'West' },
  OKC: { id: 1330, name: 'Oklahoma City Thunder', conference: 'West' },
  PHX: { id: 1320, name: 'Phoenix Suns', conference: 'West' },
  POR: { id: 1324, name: 'Portland Trail Blazers', conference: 'West' },
  SAC: { id: 1325, name: 'Sacramento Kings', conference: 'West' },
  SAS: { id: 1316, name: 'San Antonio Spurs', conference: 'West' },
  UTA: { id: 1318, name: 'Utah Jazz', conference: 'West' },
} as const satisfies Record<string, NbaTeam>;

export type NbaTeamCode = keyof typeof NBA_TEAMS;

export const NBA_TEAM_CODES = Object.keys(NBA_TEAMS) as [NbaTeamCode, ...NbaTeamCode[]];

const CODE_BY_ID = new Map<number, NbaTeamCode>(NBA_TEAM_CODES.map((code) => [NBA_TEAMS[code].id, code]));

export function getNbaTeamCode(teamId: number): NbaTeamCode | undefined {
  return CODE_BY_ID.get(teamId);
}
