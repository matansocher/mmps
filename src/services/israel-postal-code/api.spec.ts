import axios from 'axios';
import { findPostalCodes } from './api';

vi.mock('axios', () => ({ default: { post: vi.fn() } }));

function mockResults(...rows: readonly (readonly [street: string, houseNumber: string, city: string, zipcode: string])[]): void {
  const results = rows.map(([street_name, house_number, location_name, zipcode]) => ({ zipcode, raw: { street_name, house_number, location_name } }));
  vi.mocked(axios.post).mockResolvedValueOnce({ data: { results } });
}

describe('findPostalCodes()', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test.each([
    { name: 'a partial city name', address: { street: 'ויצמן', houseNumber: 14, city: 'תל אביב' }, row: ['ויצמן', '00014', 'תל אביב - יפו', '6423914'] as const },
    { name: 'a city spelling variant', address: { street: 'רוטשילד', houseNumber: 1, city: 'פתח תקוה' }, row: ['רוטשילד', '00001', 'פתח תקווה', '4934001'] as const },
    { name: 'a street prefix', address: { street: "שד' רגר", houseNumber: 30, city: 'באר שבע' }, row: ['שד רגר יצחק', '00030', 'באר שבע', '8489521'] as const },
    { name: 'different quote marks', address: { street: 'ז׳בוטינסקי', houseNumber: 7, city: 'רמת-גן' }, row: ["ז'בוטינסקי", '00007', 'רמת גן', '5252007'] as const },
  ])('should match $name', async ({ address, row }) => {
    mockResults(row);

    expect(await findPostalCodes(address)).toEqual([{ postalCode: row[3], street: row[0], houseNumber: address.houseNumber, city: row[2] }]);
  });

  it('should drop fuzzy results for another city, street or house number', async () => {
    mockResults(["שד' ירושלים", '00097', 'תל אביב - יפו', '6818031'], ['הרצל', '00097', 'ירושלים', '9600000'], ['יפו', '00095', 'ירושלים', '9434000']);

    expect(await findPostalCodes({ street: 'יפו', houseNumber: 97, city: 'ירושלים' })).toEqual([]);
  });

  it('should return every postal code of a building that has several', async () => {
    mockResults(['דיזנגוף', '00050', 'תל אביב - יפו', '6433267'], ['דיזנגוף', '00050', 'תל אביב - יפו', '6433222']);

    const matches = await findPostalCodes({ street: 'דיזנגוף', houseNumber: 50, city: 'תל אביב' });

    expect(matches.map(({ postalCode }) => postalCode)).toEqual(['6433267', '6433222']);
  });

  it('should return an empty list when nothing is found', async () => {
    vi.mocked(axios.post).mockResolvedValueOnce({ data: {} });

    expect(await findPostalCodes({ street: 'אין', houseNumber: 1, city: 'כזה' })).toEqual([]);
  });
});
