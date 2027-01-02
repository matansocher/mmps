import { WoltRestaurant } from '@shared/wolt';
import { CITIES_SLUGS_SUPPORTED } from '../wolt.config';

const MIN_SEARCH_WORD_LENGTH = 3;
// shorter words are one letter away from too many others
const MIN_TYPO_WORD_LENGTH = 5;
const MIN_TWO_TYPOS_WORD_LENGTH = 8;
// shorter words turn up by chance where two words of a name meet
const MIN_JOINED_WORD_LENGTH = 5;
const WOLT_LINK_REGEX = /wolt\.com\/\S*?\/(?:restaurant|venue)\/([^/?#\s]+)/i;
const ISRAEL_LINK_REGEX = /wolt\.com\/(?:\S*?\/)?isr\/([^/\s]+)\/(?:restaurant|venue)\/([^/?#\s]+)/i;

export function hasWoltLink(text: string): boolean {
  return WOLT_LINK_REGEX.test(text);
}

// null for a link outside Israel
export function parseWoltLink(text: string): { readonly area: string; readonly slug: string } | null {
  const match = text.match(ISRAEL_LINK_REGEX);
  return match && { area: match[1], slug: match[2] };
}

function normalize(str: string): string {
  return str
    .replace(/[®™©]/g, '')
    .normalize('NFKD') // split accents from their letters: é -> e + accent
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['"`´‘’‚‛ʼ′“”„″׳״?!,.–—-]/g, '') // phones type curly or Hebrew quotes instead of the straight ones
    .replace(/\s+/g, ' ')
    .trim();
}

function compareAreas(a: WoltRestaurant, b: WoltRestaurant): number {
  return CITIES_SLUGS_SUPPORTED.indexOf(a.area) - CITIES_SLUGS_SUPPORTED.indexOf(b.area);
}

// Short words ("a", "to", "in") are contained in almost every name, so they are dropped unless the whole search is short
function getSearchWords(searchInput: string): string[] {
  const words = searchInput.split(/\s+/).map(normalize).filter(Boolean);
  const longWords = words.filter((word) => word.length >= MIN_SEARCH_WORD_LENGTH);
  return longWords.length ? longWords : words;
}

type Candidate = {
  readonly restaurant: WoltRestaurant;
  readonly name: string;
  readonly joinedName: string;
};

// number of inserted, removed, replaced or swapped letters that separate two words
function countTypos(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  rows[0] = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
      }
    }
  }
  return rows[a.length][b.length];
}

function isTypoOf(searchWord: string, nameWord: string): boolean {
  if (searchWord.length < MIN_TYPO_WORD_LENGTH || searchWord[0] !== nameWord[0]) return false;
  const maxTypos = searchWord.length >= MIN_TWO_TYPOS_WORD_LENGTH ? 2 : 1;
  return Math.abs(searchWord.length - nameWord.length) <= maxTypos && countTypos(searchWord, nameWord) <= maxTypos;
}

function hasWord({ name, joinedName }: Candidate, word: string): boolean {
  return name.includes(word) || (word.length >= MIN_JOINED_WORD_LENGTH && joinedName.includes(word));
}

// how close a name is to the whole search, lower is better. The branch in "Giraffe | Tel Aviv" doesn't count against it
function getPhraseRank({ name, joinedName }: Candidate, joinedSearch: string): number {
  const joinedBrand = name.split('|')[0].replaceAll(' ', '');
  if (joinedBrand === joinedSearch || joinedName === joinedSearch) return 0;
  if (joinedName.startsWith(joinedSearch)) return 1;
  return joinedName.includes(joinedSearch) ? 2 : 3;
}

// sorted by number of matched words, closeness to the whole search, whether Wolt reports it right now, and the order of areas in SUPPORTED_CITIES
export function getRestaurantsByName(restaurants: WoltRestaurant[], searchInput: string): WoltRestaurant[] {
  if (!searchInput || searchInput.trim() === '') {
    return [];
  }

  const linkSlug = searchInput.match(WOLT_LINK_REGEX)?.[1]?.toLowerCase();
  if (linkSlug) {
    return restaurants.filter((restaurant) => restaurant.slug?.toLowerCase() === linkSlug).sort(compareAreas);
  }

  const candidates = restaurants.map((restaurant): Candidate => {
    const name = normalize(restaurant.name);
    return { restaurant, name, joinedName: name.replaceAll(' ', '') };
  });
  // a word that no restaurant has is probably misspelled, so only then similar words count
  const matchers = getSearchWords(searchInput).map((word) => {
    const isKnownWord = candidates.some((candidate) => hasWord(candidate, word));
    return (candidate: Candidate) => (isKnownWord ? hasWord(candidate, word) : candidate.name.split(' ').some((nameWord) => isTypoOf(word, nameWord)));
  });

  const joinedSearch = normalize(searchInput).replaceAll(' ', '');
  return candidates
    .map((candidate) => ({
      restaurant: candidate.restaurant,
      matches: matchers.filter((isMatch) => isMatch(candidate)).length,
      phraseRank: getPhraseRank(candidate, joinedSearch),
    }))
    .filter(({ matches }) => matches > 0)
    .sort(
      (a, b) => b.matches - a.matches || a.phraseRank - b.phraseRank || Number(a.restaurant.isMissing ?? false) - Number(b.restaurant.isMissing ?? false) || compareAreas(a.restaurant, b.restaurant),
    )
    .map(({ restaurant }) => restaurant);
}
