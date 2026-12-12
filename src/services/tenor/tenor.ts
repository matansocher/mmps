import axios from 'axios';
import { getErrorMessage, Logger } from '@core/utils';

const logger = new Logger('tenor');

const TENOR_BASE_URL = 'https://g.tenor.com/v1/search';
const API_KEY = 'LIVDSRZULELA';

export async function searchMeme(search: string): Promise<string | null> {
  try {
    const limit = 50;
    const url = `${TENOR_BASE_URL}`;
    const params = {
      q: search,
      key: API_KEY,
      limit,
    };
    const result = await axios.get(url, { params });
    const { results } = result.data;
    const selected = results[Math.floor(Math.random() * results.length)];
    return selected?.media[0].gif.url ?? null;
  } catch (err) {
    logger.warn(`Meme search failed: ${getErrorMessage(err)}`);
    return null;
  }
}
