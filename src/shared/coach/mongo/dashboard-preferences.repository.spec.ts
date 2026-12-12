import { getMongoCollection } from '@core/mongo';
import { getOrCreateDashboardAccessToken } from './dashboard-preferences.repository';

vi.mock('@core/mongo', () => ({ getMongoCollection: vi.fn() }));

const DEFAULTS = { competitionIds: [7], favoriteTeams: [], eventTypes: [] };

describe('getOrCreateDashboardAccessToken()', () => {
  const findOne = vi.fn();
  const updateOne = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getMongoCollection).mockReturnValue({ findOne, updateOne } as never);
  });

  it('should keep returning the existing token so shared dashboard links stay valid', async () => {
    findOne.mockResolvedValue({ telegramUserId: 1, accessToken: 'existing' });

    expect(await getOrCreateDashboardAccessToken(1, DEFAULTS)).toEqual('existing');
    expect(updateOne).not.toHaveBeenCalled();
  });

  it('should add a token to existing preferences without overwriting them with the defaults', async () => {
    findOne.mockResolvedValue({ telegramUserId: 1, competitionIds: [1, 2] });

    const token = await getOrCreateDashboardAccessToken(1, DEFAULTS);

    const [filter, update] = updateOne.mock.calls[0];
    expect(filter).toEqual({ telegramUserId: 1 });
    expect(update.$set).toEqual({ accessToken: token, updatedAt: expect.any(Date) });
    expect(update.$setOnInsert).toMatchObject(DEFAULTS);
  });

  it('should give every user a different url-safe token', async () => {
    findOne.mockResolvedValue(null);

    const [first, second] = [await getOrCreateDashboardAccessToken(1, DEFAULTS), await getOrCreateDashboardAccessToken(2, DEFAULTS)];

    expect(first).toMatch(/^[\w-]{32}$/);
    expect(first === second).toEqual(false);
  });
});
