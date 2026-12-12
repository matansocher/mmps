import { ObjectId } from 'mongodb';
import { getRecipe, getRecipes } from './cooker';
import { generateRecipeString } from './generate-recipe-string';
import { getAllRecipes, getARecipe } from './mongo';
import type { Recipe } from './types';

const redis = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn(), del: vi.fn() }));

vi.mock('@core/services/redis', () => ({ getRedisConnection: () => redis }));
vi.mock('./mongo', () => ({ getAllRecipes: vi.fn(), getARecipe: vi.fn() }));

const RECIPE: Recipe = {
  _id: new ObjectId(),
  chatId: 1,
  title: 'Pasta',
  ingredients: ['pasta', 'salt'],
  instructions: 'Boil it',
  tags: ['quick', 'dinner'],
  emoji: '🍝',
  link: 'https://example.com/pasta',
  createdAt: new Date('2026-08-01T00:00:00.000Z'),
  updatedAt: new Date('2026-08-01T00:00:00.000Z'),
};

describe('cooker', () => {
  // Redis keeps JSON, so ids come back from the cache as strings.
  const fromCache = (recipe: Recipe) => JSON.parse(JSON.stringify(recipe));

  beforeEach(() => {
    vi.resetAllMocks();
    const stored = new Map<string, string>();
    redis.get.mockImplementation(async (key: string) => stored.get(key) ?? null);
    redis.set.mockImplementation(async (key: string, value: string) => {
      stored.set(key, value);
    });
  });

  it('should load recipes from the database once and then serve them from the cache', async () => {
    vi.mocked(getAllRecipes).mockResolvedValue([RECIPE]);

    expect(await getRecipes(1)).toEqual([RECIPE]);
    expect(await getRecipes(1)).toEqual([fromCache(RECIPE)]);
    expect(await getRecipe(1, RECIPE._id.toString())).toEqual(fromCache(RECIPE));
    expect(getAllRecipes).toHaveBeenCalledTimes(1);
    expect(getARecipe).not.toHaveBeenCalled();
  });

  it('should not show one chat the cached recipes of another', async () => {
    vi.mocked(getAllRecipes).mockImplementation(async (chatId) => (chatId === 1 ? [RECIPE] : []));
    vi.mocked(getARecipe).mockResolvedValue(null);
    await getRecipes(1);

    expect(await getRecipes(2)).toEqual([]);
    expect(await getRecipe(2, RECIPE._id.toString())).toEqual(null);
  });

  it('should fall back to the database for a recipe that is not cached', async () => {
    vi.mocked(getARecipe).mockResolvedValue(RECIPE);

    expect(await getRecipe(1, RECIPE._id.toString())).toEqual(RECIPE);
  });
});

describe('generateRecipeString()', () => {
  it('should render every section of a full recipe', () => {
    expect(generateRecipeString(RECIPE)).toEqual(['*🍝 Pasta*', 'מצרכים:\npasta\nsalt', 'Boil it', '[למתכון המלא](https://example.com/pasta)', '#quick, #dinner'].join('\n\n'));
  });

  test.each([{ tags: [] }, { tags: undefined }])('should leave out the optional emoji, link and tags ($tags) without blank sections', ({ tags }) => {
    expect(generateRecipeString({ ...RECIPE, emoji: undefined, link: undefined, tags })).toEqual(['*Pasta*', 'מצרכים:\npasta\nsalt', 'Boil it'].join('\n\n'));
  });
});
