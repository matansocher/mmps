export type NbaConference = 'East' | 'West';

export type NbaTeam = {
  readonly id: number; // 365Scores competitor id
  readonly name: string;
  readonly hebrewName: string;
  readonly conference: NbaConference;
};

export const NBA_TEAMS = {
  ATL: { id: 1307, name: 'Atlanta Hawks', hebrewName: 'אטלנטה הוקס', conference: 'East' },
  BOS: { id: 1300, name: 'Boston Celtics', hebrewName: 'בוסטון סלטיקס', conference: 'East' },
  BKN: { id: 1308, name: 'Brooklyn Nets', hebrewName: 'ברוקלין נטס', conference: 'East' },
  CHA: { id: 1311, name: 'Charlotte Hornets', hebrewName: 'שארלוט הורנטס', conference: 'East' },
  CHI: { id: 1310, name: 'Chicago Bulls', hebrewName: 'שיקגו בולס', conference: 'East' },
  CLE: { id: 1303, name: 'Cleveland Cavaliers', hebrewName: 'קליבלנד קאבלירס', conference: 'East' },
  DET: { id: 1301, name: 'Detroit Pistons', hebrewName: 'דטרויט פיסטונס', conference: 'East' },
  IND: { id: 1309, name: 'Indiana Pacers', hebrewName: 'אינדיאנה פייסרס', conference: 'East' },
  MIA: { id: 1314, name: 'Miami Heat', hebrewName: 'מיאמי היט', conference: 'East' },
  MIL: { id: 1312, name: 'Milwaukee Bucks', hebrewName: 'מילווקי באקס', conference: 'East' },
  NYK: { id: 1313, name: 'New York Knicks', hebrewName: 'ניו יורק ניקס', conference: 'East' },
  ORL: { id: 1302, name: 'Orlando Magic', hebrewName: "אורלנדו מג'יק", conference: 'East' },
  PHI: { id: 1306, name: 'Philadelphia 76ers', hebrewName: 'פילדלפיה 76', conference: 'East' },
  TOR: { id: 1305, name: 'Toronto Raptors', hebrewName: 'טורונטו ראפטורס', conference: 'East' },
  WAS: { id: 1304, name: 'Washington Wizards', hebrewName: 'וושינגטון וויזארדס', conference: 'East' },
  DAL: { id: 1321, name: 'Dallas Mavericks', hebrewName: 'דאלאס מאבריקס', conference: 'West' },
  DEN: { id: 1323, name: 'Denver Nuggets', hebrewName: 'דנבר נאגטס', conference: 'West' },
  GSW: { id: 1322, name: 'Golden State Warriors', hebrewName: 'גולדן סטייט ווריורס', conference: 'West' },
  HOU: { id: 1319, name: 'Houston Rockets', hebrewName: 'יוסטון רוקטס', conference: 'West' },
  LAC: { id: 1326, name: 'Los Angeles Clippers', hebrewName: "לוס אנג'לס קליפרס", conference: 'West' },
  LAL: { id: 1317, name: 'Los Angeles Lakers', hebrewName: "לוס אנג'לס לייקרס", conference: 'West' },
  MEM: { id: 1327, name: 'Memphis Grizzlies', hebrewName: 'ממפיס גריזליס', conference: 'West' },
  MIN: { id: 1328, name: 'Minnesota Timberwolves', hebrewName: 'מינסוטה טימברוולבס', conference: 'West' },
  NOP: { id: 1315, name: 'New Orleans Pelicans', hebrewName: 'ניו אורלינס פליקנס', conference: 'West' },
  OKC: { id: 1330, name: 'Oklahoma City Thunder', hebrewName: "אוקלהומה סיטי ת'אנדר", conference: 'West' },
  PHX: { id: 1320, name: 'Phoenix Suns', hebrewName: 'פיניקס סאנס', conference: 'West' },
  POR: { id: 1324, name: 'Portland Trail Blazers', hebrewName: 'פורטלנד טרייל בלייזרס', conference: 'West' },
  SAC: { id: 1325, name: 'Sacramento Kings', hebrewName: 'סקרמנטו קינגס', conference: 'West' },
  SAS: { id: 1316, name: 'San Antonio Spurs', hebrewName: 'סן אנטוניו ספרס', conference: 'West' },
  UTA: { id: 1318, name: 'Utah Jazz', hebrewName: "יוטה ג'אז", conference: 'West' },
} as const satisfies Record<string, NbaTeam>;

export type NbaTeamCode = keyof typeof NBA_TEAMS;

export const NBA_TEAM_CODES = Object.keys(NBA_TEAMS) as [NbaTeamCode, ...NbaTeamCode[]];

const CODE_BY_ID = new Map<number, NbaTeamCode>(NBA_TEAM_CODES.map((code) => [NBA_TEAMS[code].id, code]));

export function getNbaTeamCode(teamId: number): NbaTeamCode | undefined {
  return CODE_BY_ID.get(teamId);
}
