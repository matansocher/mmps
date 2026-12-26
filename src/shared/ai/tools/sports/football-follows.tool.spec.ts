import { COMPETITION_IDS_MAP, searchCompetitors } from '@services/scores-365';
import { getSubscription, saveSubscriptionPreferences } from '@shared/coach';
import type { Subscription, SubscriptionFollows } from '@shared/coach';
import { footballFollowsTool } from './football-follows.tool';

vi.mock('@core/config', async (importOriginal) => ({ ...(await importOriginal<typeof import('@core/config')>()), MY_USER_ID: 1 }));
vi.mock('@services/scores-365', async (importOriginal) => ({ ...(await importOriginal<typeof import('@services/scores-365')>()), searchCompetitors: vi.fn() }));
vi.mock('@shared/coach', async (importOriginal) => ({ ...(await importOriginal<typeof import('@shared/coach')>()), getSubscription: vi.fn(), saveSubscriptionPreferences: vi.fn() }));

const { PREMIER_LEAGUE, LA_LIGA, BUNDESLIGA } = COMPETITION_IDS_MAP;
const BARCELONA = { id: 132, name: 'FC Barcelona' };
const INTER_MILAN = { id: 224, name: 'Inter Milan' };
const INTER_MIAMI = { id: 54729, name: 'Inter Miami' };

function mockFollows(follows: SubscriptionFollows | null): void {
  vi.mocked(getSubscription).mockResolvedValue(follows as Subscription | null);
}

async function invoke(input: Parameters<typeof footballFollowsTool.invoke>[0]) {
  return JSON.parse(String(await footballFollowsTool.invoke(input)));
}

describe('footballFollowsTool', () => {
  beforeEach(() => vi.resetAllMocks());

  it('should list every league when nothing was picked', async () => {
    mockFollows(null);

    const { following } = await invoke({ action: 'list' });

    expect(following).toMatchObject({ allLeagues: true, teams: [] });
    expect(following.leagues).toContain('LA_LIGA');
  });

  it('should follow leagues and teams on top of the current ones', async () => {
    mockFollows({ customLeagues: [PREMIER_LEAGUE], customTeams: [INTER_MILAN] });
    vi.mocked(searchCompetitors).mockResolvedValue([BARCELONA, { id: 9130, name: 'Barcelona SC' }]);

    const result = await invoke({ action: 'follow', leagues: ['PREMIER_LEAGUE', 'LA_LIGA'], teams: ['Barcelona'] });

    expect(saveSubscriptionPreferences).toHaveBeenCalledExactlyOnceWith(1, { customLeagues: [PREMIER_LEAGUE, LA_LIGA], customTeams: [INTER_MILAN, BARCELONA] });
    expect(result).toMatchObject({ success: true, matchedTeams: ['FC Barcelona'], teamsNotFound: [] });
  });

  it('should prefer an exact team name over a more popular result', async () => {
    mockFollows({ customLeagues: [LA_LIGA] });
    vi.mocked(searchCompetitors).mockResolvedValue([INTER_MILAN, INTER_MIAMI]);

    expect((await invoke({ action: 'follow', teams: ['inter miami'] })).matchedTeams).toEqual(['Inter Miami']);
  });

  it('should not save when no team was found', async () => {
    mockFollows(null);
    vi.mocked(searchCompetitors).mockResolvedValue([]);

    expect(await invoke({ action: 'follow', teams: ['Nowhere FC'] })).toMatchObject({ success: false, teamsNotFound: ['Nowhere FC'] });
    expect(saveSubscriptionPreferences).not.toHaveBeenCalled();
  });

  it('should remove one league from the default of all leagues', async () => {
    mockFollows(null);

    const { following } = await invoke({ action: 'unfollow', leagues: ['BUNDESLIGA'] });

    const [, saved] = vi.mocked(saveSubscriptionPreferences).mock.calls[0];
    expect(saved.customLeagues).toEqual(Object.values(COMPETITION_IDS_MAP).filter((id) => id !== BUNDESLIGA));
    expect(following.allLeagues).toEqual(false);
  });

  it('should allow removing the last league while a team is followed', async () => {
    mockFollows({ customLeagues: [LA_LIGA], customTeams: [BARCELONA] });

    expect((await invoke({ action: 'unfollow', leagues: ['LA_LIGA'] })).following).toEqual({ allLeagues: false, leagues: [], teams: ['FC Barcelona'] });
  });

  test.each([
    { action: 'hide_results' as const, hideResults: true },
    { action: 'show_results' as const, hideResults: false },
  ])('should save only the results setting on $action', async ({ action, hideResults }) => {
    mockFollows({ customLeagues: [LA_LIGA] });

    expect(await invoke({ action })).toEqual({ success: true, hideResults });
    expect(saveSubscriptionPreferences).toHaveBeenCalledExactlyOnceWith(1, { hideResults });
  });

  test.each([
    { name: 'the last league', follows: { customLeagues: [LA_LIGA] }, input: { leagues: ['LA_LIGA' as const] } },
    { name: 'the last team', follows: { customLeagues: [], customTeams: [BARCELONA] }, input: { teams: ['Barcelona'] } },
    { name: 'an ambiguous team', follows: { customLeagues: [LA_LIGA], customTeams: [INTER_MILAN, INTER_MIAMI] }, input: { teams: ['Inter'] } },
    { name: 'a team that is not followed', follows: { customLeagues: [LA_LIGA] }, input: { teams: ['Arsenal'] } },
  ])('should not save when unfollowing $name', async ({ follows, input }) => {
    mockFollows(follows);

    expect((await invoke({ action: 'unfollow', ...input })).success).toEqual(false);
    expect(saveSubscriptionPreferences).not.toHaveBeenCalled();
  });
});
