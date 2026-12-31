import { buildOntopoBookingLink, parseOntopoPageId } from './booking-link';

describe('parseOntopoPageId()', () => {
  test.each([
    { url: 'https://ontopo.com/he/il/page/68676580', expected: '68676580' },
    { url: 'https://ontopo.com/en/il/page/collective?date=20261231', expected: 'collective' },
    { url: 'https://www.ontopo.com/he/il/page/68676580/', expected: '68676580' },
    { url: 'https://ontopo.com/he/il/hasharon/tags/cocktails', expected: undefined },
    { url: 'https://ontopo.com.example.com/he/il/page/68676580', expected: undefined },
    { url: 'קולקטיב', expected: undefined },
  ])('should return $expected for $url', ({ url, expected }) => {
    expect(parseOntopoPageId(url)).toEqual(expected);
  });
});

describe('buildOntopoBookingLink()', () => {
  it('should fill in the date, time and party size', () => {
    expect(buildOntopoBookingLink('68676580', { date: '2026-12-31', time: '19:00', partySize: 2 })).toEqual('https://ontopo.com/he/il/page/68676580?date=20261231&time=1900&size=2');
  });
});
