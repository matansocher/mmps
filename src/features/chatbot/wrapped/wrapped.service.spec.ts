import { getWrappedExtras, getWrappedStory, saveWrappedStory } from './wrapped.repository';
import { getOrCreateWrappedStory } from './wrapped.service';

vi.mock('./wrapped.repository', () => ({ getWrappedExtras: vi.fn(), getWrappedStory: vi.fn(), saveWrappedStory: vi.fn() }));

describe('getOrCreateWrappedStory()', () => {
  test('should add the current extras to a saved story, without the facts', async () => {
    vi.mocked(getWrappedStory).mockResolvedValue({ year: 2026, headline: 'saved', extras: { nickname: 'old' } } as Awaited<ReturnType<typeof getWrappedStory>>);
    vi.mocked(getWrappedExtras).mockResolvedValue({ nickname: 'new', facts: ['private'] });
    expect(await getOrCreateWrappedStory()).toEqual({ year: 2026, headline: 'saved', extras: { nickname: 'new' } });
    expect(saveWrappedStory).not.toHaveBeenCalled();
  });
});
