import type { CompetitionDetails } from '@services/scores-365';
import { generateMatchResultsString } from './generate-match-details-string';

function createDetails(homeScore: number, awayScore: number, statusText: string): CompetitionDetails[] {
  const match = {
    id: 1,
    startTime: '2026-12-05T18:30:00Z',
    statusText,
    gameTime: -1,
    homeCompetitor: { id: 10, name: 'Brighton & Hove', score: homeScore },
    awayCompetitor: { id: 20, name: 'Chelsea', score: awayScore },
    channel: 'Sport 1',
  };
  return [{ competition: { id: 1, name: 'League' }, matches: [match] }] as unknown as CompetitionDetails[];
}

describe('generateMatchResultsString()', () => {
  it('should show the result as Markdown by default', () => {
    expect(generateMatchResultsString(createDetails(2, 1, 'הסתיים'))).toEqual('League 🏟️\n⚽️ 20:30 Brighton & Hove 2 - 1 Chelsea - (*Sport 1*)');
  });

  it('should cover only the result, as HTML, when results are hidden', () => {
    expect(generateMatchResultsString(createDetails(2, 1, 'הסתיים'), { hideResults: true })).toEqual(
      'League 🏟️\n⚽️ 20:30 Brighton &amp; Hove <tg-spoiler>2 - 1</tg-spoiler> Chelsea - (<b>Sport 1</b>)',
    );
  });

  it('should not reveal that a match went to penalties when results are hidden', () => {
    expect(generateMatchResultsString(createDetails(1, 1, 'לאחר פנדלים'), { hideResults: true })).not.toContain('לאחר פנדלים');
  });

  it('should not cover a match that has no result yet', () => {
    expect(generateMatchResultsString(createDetails(-1, -1, 'טרם החל'), { hideResults: true })).not.toContain('tg-spoiler');
  });
});
