import { toZonedTime } from 'date-fns-tz';
import { DEFAULT_TIMEZONE } from '@core/config';
import { escapeHtml } from '@core/utils';
import { type Competition, COMPETITIONS, type MatchDetails } from '@services/scores-365';
import { classifyMatchStatus } from './classify-match-status';

export type MatchResultsStringOptions = {
  readonly hideResults?: boolean;
};

// Returns Markdown, or HTML when results are hidden, since legacy Markdown has no spoilers.
export function generateMatchResultsString(data: { competition: Competition; matches: MatchDetails[] }[], { hideResults = false }: MatchResultsStringOptions = {}): string {
  return data
    .map(({ competition, matches }) => {
      const leagueName = hideResults ? escapeHtml(competition.name) : competition.name;
      const matchResults = matches?.map((matchDetails) => getSingleMatchString(matchDetails, hideResults)).join('\n') || [];
      const relevantCompetition = COMPETITIONS.find((c) => c.id === competition.id);
      const competitionLogo = relevantCompetition?.icon || '🏟️';
      return `${leagueName} ${competitionLogo}\n${matchResults}`;
    })
    .join('\n\n');
}

function getScoreString(homeScore: number, awayScore: number, hideResults: boolean): string {
  const [home, away] = [homeScore, awayScore].map((score) => (score === -1 ? '' : (score ?? '')));
  const score = `${home} - ${away}`;
  return hideResults && score !== ' - ' ? `<tg-spoiler>${score.trim()}</tg-spoiler>` : score;
}

function getChannelString(channel: string, hideResults: boolean): string {
  return hideResults ? `(<b>${escapeHtml(channel)}</b>)` : `(*${channel}*)`;
}

function getSingleMatchString(matchDetails: MatchDetails, hideResults: boolean): string {
  const { startTime, homeCompetitor, awayCompetitor, gameTime, statusText, channel } = matchDetails;
  const displayStartTime = toZonedTime(new Date(startTime), DEFAULT_TIMEZONE).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  // A status like "after penalties" gives away a draw, so it is dropped when results are hidden.
  const matchEnded = statusText.includes('הסתיים') || (hideResults && classifyMatchStatus(matchDetails) === 'finished');
  const result = [
    '⚽️',
    displayStartTime,
    hideResults ? escapeHtml(homeCompetitor.name) : homeCompetitor.name,
    getScoreString(homeCompetitor.score, awayCompetitor.score, hideResults),
    hideResults ? escapeHtml(awayCompetitor.name) : awayCompetitor.name,
    '-',
    matchEnded || gameTime === -1 ? '' : gameTime,
    statusText === 'טרם החל' || matchEnded ? '' : statusText,
    channel ? getChannelString(channel, hideResults) : '',
    // `<a href="https://google.com">google</a>`,
  ]
    .join(' ')
    .replaceAll('  ', ' ')
    .replaceAll('  ', ' ')
    .replaceAll('  ', ' ')
    .trim();
  return result.endsWith(' -') ? result.slice(0, -2) : result;
}
