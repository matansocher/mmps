import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { getLiveRumours } from '@services/transfer-tracker';
import type { TransferRumour } from '@services/transfer-tracker';
import { isNotableRumour } from '@shared/transfer-tracker';

const MAX_RESULTS = 15;

const schema = z.object({
  player: z.string().trim().min(2).optional().describe('Player name in English, e.g. "Osimhen". The last name is enough.'),
  club: z
    .string()
    .trim()
    .min(2)
    .optional()
    .describe('Club name in English, without abbreviations: "Manchester United", not "Man Utd". Use the shortest distinctive part when spellings vary, e.g. "Bayern", "Atletico", "Paris".'),
  direction: z.enum(['in', 'out']).optional().describe('Only with club: in = players it may sign, out = players it may lose. Omit for both.'),
  status: z.enum(['rumour', 'imminent', 'agreed', 'confirmed', 'collapsed']).optional().describe('Only moves at this deal stage. Omit for all stages.'),
});

type TransfersQuery = z.infer<typeof schema>;

// "Atlético" and "Paris Saint-Germain" should match "atletico" and "paris saint germain".
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/ø/g, 'o')
    .replace(/ł/g, 'l')
    .replace(/ı/g, 'i')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function includesName(name: string | null | undefined, search: string): boolean {
  return normalize(name ?? '').includes(normalize(search));
}

function matchesClub({ fromClub, toClub }: TransferRumour, club: string, direction: TransfersQuery['direction']): boolean {
  const isLeaving = direction !== 'in' && includesName(fromClub?.name, club);
  const isJoining = direction !== 'out' && includesName(toClub?.name, club);
  return isLeaving || isJoining;
}

function matchesQuery(rumour: TransferRumour, { player, club, direction, status }: TransfersQuery): boolean {
  if (status && rumour.status !== status) {
    return false;
  }
  // The live feed covers minor leagues too, so a general question gets the same selection as the daily digest.
  if (!player && !club) {
    return isNotableRumour(rumour);
  }
  return (!player || includesName(rumour.playerName, player)) && (!club || matchesClub(rumour, club, direction));
}

function toResult(rumour: TransferRumour) {
  return {
    player: rumour.playerName,
    age: rumour.playerAge,
    position: rumour.playerPosition,
    from: rumour.fromClub?.name ?? null,
    to: rumour.toClub?.name ?? null,
    status: rumour.status,
    type: rumour.type,
    probability: rumour.probability,
    fee: rumour.feeLabel,
    marketValueEur: rumour.marketValueEur,
    summary: rumour.summary,
    source: rumour.primarySource?.name ?? null,
    sourceUrl: rumour.sourceUrl,
    reportedAt: rumour.reportedAt,
  };
}

async function runner(query: TransfersQuery): Promise<string> {
  const rumours = await getLiveRumours();
  const matches = rumours.filter((rumour) => matchesQuery(rumour, query)).sort((a, b) => b.probability - a.probability || b.prominence - a.prominence);
  return JSON.stringify({ total: matches.length, transfers: matches.slice(0, MAX_RESULTS).map(toResult) });
}

export const footballTransfersTool = tool(runner, {
  name: 'football_transfers',
  description: `Get live football transfer news and rumours: who may move where, how likely it is, the fee and the source. Use it for questions about signings, rumours and deals of a player or a club, or the transfer market in general. Not for match results, tables or squads.
Rules:
- Without player or club it returns the notable moves around the top-5 European leagues.
- Results are sorted by probability (0-100) and capped at ${MAX_RESULTS}; total is the full count.
- Stages: rumour, imminent, agreed (between the clubs), confirmed (done), collapsed (off). Never present a rumour as a done deal.
- An empty result means there is no live rumour. Say so, or use web_search if the user asks about an older transfer.
- Reply with a short list: player, from → to, stage, probability and fee, most likely first. Skip moves under 10% unless the user asked about that player or nothing else was found. Link the source when sourceUrl is given.`,
  schema,
});
