import { BaseCache } from '@core/services';
import { Recipe } from '../types';

const validForMinutes = 200;

export class RecipesCacheService extends BaseCache<Recipe[]> {
  constructor() {
    super(validForMinutes, 'cooker:recipes');
  }

  async getAllRecipes(chatId: number): Promise<Recipe[]> {
    return (await this.getFromCache(`${chatId}`)) || [];
  }

  async getARecipe(chatId: number, recipeId: string): Promise<Recipe | null> {
    const recipes = await this.getAllRecipes(chatId);
    return recipes.find((recipe) => recipe._id.toString() === recipeId) || null;
  }

  async saveRecipes(chatId: number, data: Recipe[]): Promise<void> {
    await this.saveToCache(`${chatId}`, data);
  }
}

const recipesCacheService = new RecipesCacheService();
export { recipesCacheService };
