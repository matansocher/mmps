import { TOP5_LEAGUE_IDS } from '@services/transfer-tracker';
import type { TransferRumour } from '@services/transfer-tracker';

const MIN_PROMINENCE = 50; // 0-92 caliber + media attention score
const MIN_MARKET_VALUE_EUR = 20_000_000;
const MIN_PROBABILITY = 30;
// Big names are linked with everyone, mostly at 1-5%, so even they need some chance of moving.
const BIG_MONEY_EUR = 30_000_000;
const MIN_BIG_MONEY_PROBABILITY = 10;

function isLikelyEnough({ status, probability, marketValueEur }: TransferRumour): boolean {
  // Past the rumour stage the news is the stage itself. A collapsed deal, for one, has almost no probability left.
  if (status !== 'rumour') {
    return true;
  }
  const isBigMoney = (marketValueEur ?? 0) > BIG_MONEY_EUR;
  return probability >= (isBigMoney ? MIN_BIG_MONEY_PROBABILITY : MIN_PROBABILITY);
}

// A move worth reporting: a top-5 league club on either side, a notable player, and a real chance of happening.
export function isNotableRumour(rumour: TransferRumour): boolean {
  const isTop5 = [rumour.fromClub?.leagueId, rumour.toClub?.leagueId].some((leagueId) => leagueId != null && TOP5_LEAGUE_IDS.includes(leagueId));
  const isNotablePlayer = rumour.prominence >= MIN_PROMINENCE || (rumour.marketValueEur ?? 0) >= MIN_MARKET_VALUE_EUR;
  return isTop5 && isNotablePlayer && isLikelyEnough(rumour);
}
