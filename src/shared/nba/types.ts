import type { NbaConference, NbaTeamCode } from './teams';

export type NbaGameStatus = 'scheduled' | 'live' | 'final' | 'other';

export type NbaGame = {
  readonly id: number;
  readonly date: string; // Format: "YYYY-MM-DD" (Asia/Jerusalem)
  readonly time: string; // Format: "HH:mm" (Asia/Jerusalem)
  readonly home: string;
  readonly away: string;
  readonly homeScore: number | null;
  readonly awayScore: number | null;
  readonly status: NbaGameStatus;
  readonly statusText?: string;
  readonly stage?: string;
};

export type NbaTeamGames = {
  readonly live: readonly NbaGame[];
  readonly lastResults: readonly NbaGame[]; // Newest first
  readonly upcoming: readonly NbaGame[]; // Soonest first
};

export type NbaStandingsRow = {
  readonly position: number;
  readonly code: NbaTeamCode;
  readonly team: string;
  readonly wins?: number;
  readonly losses?: number;
  readonly pct?: string;
  readonly gamesBehind?: string;
  readonly streak?: string;
  readonly last10?: string;
  readonly homeRecord?: string;
  readonly awayRecord?: string;
  readonly zone?: string;
  readonly zoneColor?: string;
};

export type NbaStandings = Readonly<Record<NbaConference, readonly NbaStandingsRow[]>>;

export type NbaRound = 'firstRound' | 'conferenceSemifinals' | 'conferenceFinals' | 'finals';

export type NbaBracketTeam = {
  readonly code: NbaTeamCode;
  readonly name: string;
  readonly seed: number;
  readonly wins: number;
};

// Null teams are not decided yet.
export type NbaSeries = {
  readonly round: NbaRound;
  readonly top: NbaBracketTeam | null;
  readonly bottom: NbaBracketTeam | null;
  readonly winner: NbaTeamCode | null;
};

// Series are listed top to bottom, so the winners of series 2n and 2n+1 meet in series n of the next round.
export type NbaConferenceBracket = {
  readonly firstRound: readonly NbaSeries[];
  readonly semifinals: readonly NbaSeries[];
  readonly final: NbaSeries;
};

export type NbaBracket = {
  readonly season: string; // Format: "2025-26"
  readonly west: NbaConferenceBracket;
  readonly east: NbaConferenceBracket;
  readonly finals: NbaSeries;
  readonly champion: NbaTeamCode | null;
};

export type NbaPlayoffs = {
  readonly bracket: NbaBracket;
  readonly playIn: readonly NbaGame[];
  readonly hasStarted: boolean;
};
