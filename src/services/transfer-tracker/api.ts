import { ANON_KEY, BASE_URL } from './constants';
import type { RumourClub, RumourSource, TransferRumour } from './types';

type RawRumourClub = { readonly name?: string | null; readonly league?: string | null; readonly leagueId?: number | null } | null;

// Row shape of the app_rumour table, with the parts we read lifted out of its `data` column.
type RawRumourRow = {
  readonly id: string;
  readonly status: string;
  readonly probability: number | null;
  readonly confidence: string | null;
  readonly reported_at: string;
  readonly days_ago: number | null;
  readonly type: string | null;
  readonly summary: string | null;
  readonly gateSummary: string | null;
  readonly probabilityBand: string | null;
  readonly prominence: number | null;
  readonly tmValue: number | null;
  readonly feeLabel: string | null;
  readonly sourceUrl: string | null;
  readonly player: { readonly name?: string | null; readonly age?: number | null; readonly nationality?: string | null; readonly posName?: string | null } | null;
  readonly fromClub: RawRumourClub;
  readonly toClub: RawRumourClub;
  readonly primarySource: { readonly name?: string | null; readonly handle?: string | null; readonly cred?: number | null; readonly type?: string | null } | null;
};

// The full `data` column is more than ten times larger than the fields we use, so pick them one by one.
const DATA_FIELDS = ['type', 'summary', 'gateSummary', 'probabilityBand', 'prominence', 'tmValue', 'feeLabel', 'sourceUrl', 'player', 'fromClub', 'toClub', 'primarySource'];
const SELECT = ['id', 'status', 'probability', 'confidence', 'reported_at', 'days_ago', ...DATA_FIELDS.map((field) => `data->${field}`)].join(',');
const PAGE_SIZE = 1000; // the most rows the API returns per request
const REQUEST_TIMEOUT_MS = 15_000;

type GetLiveRumoursOptions = {
  readonly sinceIso?: string; // only rumours reported strictly after this ISO timestamp
};

// Fetches every currently-live rumour, oldest first, optionally only those reported since `sinceIso`.
export async function getLiveRumours({ sinceIso }: GetLiveRumoursOptions = {}): Promise<TransferRumour[]> {
  const rows: RawRumourRow[] = [];
  for (;;) {
    const page = await fetchPage(rows.length, sinceIso);
    rows.push(...page);
    if (page.length < PAGE_SIZE) {
      return rows.map(toTransferRumour);
    }
  }
}

async function fetchPage(offset: number, sinceIso?: string): Promise<RawRumourRow[]> {
  const params = new URLSearchParams({ is_live: 'eq.true', order: 'reported_at.asc,id.asc', limit: String(PAGE_SIZE), offset: String(offset), select: SELECT });
  if (sinceIso) {
    params.set('reported_at', `gt.${sinceIso}`);
  }

  const url = `${BASE_URL}/app_rumour?${params.toString()}`;
  const response = await fetch(url, { headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}` }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) {
    throw new Error(`Failed to fetch transfer rumours: ${response.status}`);
  }
  return (await response.json()) as RawRumourRow[];
}

function toClub(raw: RawRumourClub): RumourClub | null {
  if (!raw || (!raw.name && raw.leagueId == null)) {
    return null;
  }
  return { name: raw.name ?? null, league: raw.league ?? null, leagueId: raw.leagueId ?? null };
}

function toSource(raw: RawRumourRow['primarySource']): RumourSource | null {
  if (!raw || !raw.name) {
    return null;
  }
  return { name: raw.name, handle: raw.handle ?? null, cred: raw.cred ?? null, type: raw.type ?? null };
}

function toTransferRumour(row: RawRumourRow): TransferRumour {
  const player = row.player ?? {};
  return {
    id: row.id,
    status: row.status,
    type: row.type,
    probability: row.probability ?? 0,
    confidence: row.confidence,
    probabilityBand: row.probabilityBand,
    reportedAt: row.reported_at,
    daysAgo: row.days_ago,
    summary: row.summary,
    gateSummary: row.gateSummary,
    playerName: player.name ?? null,
    playerAge: player.age ?? null,
    playerNationality: player.nationality ?? null,
    playerPosition: player.posName ?? null,
    prominence: row.prominence ?? 0,
    marketValueEur: row.tmValue,
    feeLabel: row.feeLabel,
    fromClub: toClub(row.fromClub),
    toClub: toClub(row.toClub),
    primarySource: toSource(row.primarySource),
    sourceUrl: row.sourceUrl,
  };
}
