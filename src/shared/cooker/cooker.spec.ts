import { ObjectId } from 'mongodb';
import { recipesCacheService } from './cache';
import { getRecipe, getRecipes } from './cooker';
import { generateRecipeString } from './generate-recipe-string';
import { getAllRecipes, getARecipe } from './mongo';
import type { Recipe } from './types';

vi.mock('./cache', () => ({ recipesCacheService: { getAllRecipes: vi.fn(), getARecipe: vi.fn(), saveRecipes: vi.fn() } }));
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
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('should load recipes from the database and cache them on a cache miss', async () => {
    vi.mocked(recipesCacheService.getAllRecipes).mockResolvedValue([]);
    vi.mocked(getAllRecipes).mockResolvedValue([RECIPE]);

    expect(await getRecipes(1)).toEqual([RECIPE]);
    expect(recipesCacheService.saveRecipes).toHaveBeenCalledWith([RECIPE]);
  });

  it('should fall back to the database for a recipe that is not cached', async () => {
    vi.mocked(recipesCacheService.getARecipe).mockResolvedValue(null);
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
