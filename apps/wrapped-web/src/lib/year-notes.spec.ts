import { getYearNotes } from './year-notes';

describe('getYearNotes()', () => {
  it('should leave rests on empty days and climb on days in a row', () => {
    const notes = getYearNotes(['2026-01-02', '2026-01-03', '2026-01-04', '2026-01-06', '2026-12-31'], 2026);
    expect(notes).toHaveLength(365);
    expect(notes.slice(0, 7)).toEqual([null, 0, 1, 2, null, 0, null]);
    expect(notes[364]).toEqual(1);
  });
});
