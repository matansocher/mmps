import axios from 'axios';
import { MAX_RESULTS, MAX_TYPOS, POSTAL_CODE_SEARCH_URL, REQUEST_TIMEOUT_MS } from './constants';
import type { PostalAddress, PostalCodeMatch, PostalCodeSearchResponse } from './types';

const STREET_PREFIX = /^(רחוב|רח|שדרות|שד)['׳]?\s+/;

function toWords(name: string): string[] {
  return name
    .replace(/["'`״׳’]/g, '')
    .replace(/[-–־]/g, ' ')
    .replace(/וו/g, 'ו') // Spelling variants: תקווה / תקוה, קריית / קרית
    .replace(/יי/g, 'י')
    .split(/\s+/)
    .filter(Boolean);
}

// Official names are often longer than what people write: "תל אביב - יפו", "שד רגר יצחק"
function includesWords(officialName: string, name: string): boolean {
  const officialWords = toWords(officialName);
  const words = toWords(name);
  return words.length > 0 && words.every((word) => officialWords.includes(word));
}

// The search is fuzzy and falls back to other streets and cities, so only rows matching the whole address are kept.
export async function findPostalCodes({ street, houseNumber, city }: PostalAddress): Promise<PostalCodeMatch[]> {
  const streetName = street.trim().replace(STREET_PREFIX, '');
  const { data } = await axios.post<PostalCodeSearchResponse>(
    POSTAL_CODE_SEARCH_URL,
    { q: `${streetName} ${houseNumber} ${city.trim()}`, perPage: MAX_RESULTS, numTypos: MAX_TYPOS },
    { timeout: REQUEST_TIMEOUT_MS },
  );
  return (data.results ?? [])
    .map(({ zipcode, raw }) => ({ postalCode: zipcode, street: raw.street_name, houseNumber: Number(raw.house_number), city: raw.location_name }))
    .filter((match) => match.houseNumber === houseNumber && includesWords(match.city, city) && includesWords(match.street, streetName));
}
