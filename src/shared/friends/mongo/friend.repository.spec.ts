import { getMongoCollection } from '@core/mongo';
import { findMeetFriendByName } from '@shared/meet-friends';
import { findFriendByName } from './friend.repository';

vi.mock('@core/mongo', () => ({ getMongoCollection: vi.fn() }));

const NAMES = ['Danny', 'Dan', 'Anna', 'דנה', 'Dan (work)', 'J.R.', 'JxRx'];

describe.each([
  { name: 'findFriendByName()', find: findFriendByName },
  { name: 'findMeetFriendByName()', find: findMeetFriendByName },
])('$name', ({ find }) => {
  beforeEach(() => {
    const findOne = async (filter: { readonly name: RegExp }) => {
      const match = NAMES.find((name) => filter.name.test(name));
      return match ? { name: match } : null;
    };
    vi.mocked(getMongoCollection).mockReturnValue({ findOne } as never);
  });

  test.each([
    { input: 'dan', expected: { name: 'Dan' } },
    { input: '  ANNA ', expected: { name: 'Anna' } },
    { input: 'דנה', expected: { name: 'דנה' } },
    { input: 'dan (work)', expected: { name: 'Dan (work)' } },
    { input: 'Dan (work', expected: null },
    { input: 'J.R.', expected: { name: 'J.R.' } },
    { input: 'D.n', expected: null },
    { input: 'Da', expected: null },
    { input: 'ann', expected: null },
  ])('should match the full name, ignoring case and outer spaces, for "$input"', async ({ input, expected }) => {
    expect(await find(input)).toEqual(expected);
  });
});
