import { getTableTemplate } from '@core/utils';
import { CompetitionDetails } from '@services/scores-365';
import { filterFollowedMatches } from '@shared/coach';
import type { SubscriptionFollows } from '@shared/coach';
import { generateCompetitionMatchesString, generateMatchResultsString, getSportsCompetitionMatches, getSportsCompetitions, getSportsCompetitionTable, getSportsMatchesSummary } from '@shared/sports';

export class CoachService {
  async getMatchesSummary(date: string): Promise<CompetitionDetails[] | null> {
    return await getSportsMatchesSummary(date);
  }

  async getMatchesSummaryMessage(date: string, follows: SubscriptionFollows | null): Promise<string | null> {
    const summaryDetails = await this.getMatchesSummary(date);
    if (!summaryDetails) {
      return null;
    }
    return this.buildSummaryMessageFromDetails(summaryDetails, follows);
  }

  // Filters already-collected summary data to the user's leagues and teams in memory, so the scheduler can
  // fetch every league once and then hand each user only the part they follow.
  buildSummaryMessageFromDetails(summaryDetails: CompetitionDetails[], follows: SubscriptionFollows | null, hideResults = false): string | null {
    if (!summaryDetails) {
      return null;
    }
    return generateMatchResultsString(filterFollowedMatches(summaryDetails, follows), { hideResults });
  }

  async getCompetitionTable(competitionId: number): Promise<Array<{ name: string; midValue?: number; value: number }> | null> {
    const competitionTableDetails = await getSportsCompetitionTable(competitionId);
    if (!competitionTableDetails) {
      return null;
    }

    return competitionTableDetails.competitionTable.map(({ competitor, points, gamesPlayed }) => ({ name: competitor.name, midValue: gamesPlayed, value: points }));
  }

  async getCompetitionTableMessage(competitionId: number): Promise<string | null> {
    const competitionTableDetails = await this.getCompetitionTable(competitionId);
    if (!competitionTableDetails) {
      return null;
    }
    return getTableTemplate(competitionTableDetails);
  }

  async getCompetitionMatches(competitionId: number): Promise<CompetitionDetails | null> {
    return await getSportsCompetitionMatches(competitionId);
  }

  async getCompetitionMatchesMessage(competitionId: number): Promise<string | null> {
    const competitionMatches = await this.getCompetitionMatches(competitionId);
    if (!competitionMatches) {
      return null;
    }
    return generateCompetitionMatchesString(competitionMatches);
  }

  async getCompetitions() {
    return await getSportsCompetitions();
  }
}
