import { WoltRestaurant } from '@shared/wolt';
import { getRestaurantsByName, parseWoltLink } from './get-restaurants-by-name';

const mockRestaurants = [
  { name: 'Burger Bar', area: 'tel-aviv', slug: 'burger-bar' },
  { name: 'Pizza Palace', area: 'haifa', slug: 'pizza-palace' },
  { name: 'Sushi Place', area: 'jerusalem', slug: 'sushi-place' },
  { name: 'burger king', area: 'petah-tikva', slug: 'burger-king-pt' },
  { name: 'Burger Joint', area: 'hasharon', slug: 'burger-joint' },
] as WoltRestaurant[];

describe('getRestaurantsByName()', () => {
  it('should return no values when search input is empty', () => {
    expect(getRestaurantsByName(mockRestaurants, '')).toEqual([]);
    expect(getRestaurantsByName(mockRestaurants, '   ')).toEqual([]);
  });

  it('returns restaurants matching a single search word (case-insensitive)', () => {
    const result = getRestaurantsByName(mockRestaurants, 'burger');
    const names = result.map((r) => r.name);
    expect(names).toEqual(expect.arrayContaining(['Burger Bar', 'burger king', 'Burger Joint']));
    expect(result.length).toBe(3);
  });

  it('returns restaurants matching any word in a multi-word search input', () => {
    const result = getRestaurantsByName(mockRestaurants, 'sushi burger');
    const names = result.map((r) => r.name);
    expect(names).toEqual(expect.arrayContaining(['Sushi Place', 'Burger Bar', 'burger king', 'Burger Joint']));
    expect(result.length).toBe(4);
  });

  it('normalizes input and still finds matches', () => {
    const result = getRestaurantsByName(mockRestaurants, '  "Burger" ');
    const names = result.map((r) => r.name);
    expect(names).toEqual(expect.arrayContaining(['Burger Bar', 'burger king', 'Burger Joint']));
  });

  it('sorts results by area based on CITIES_SLUGS_SUPPORTED order', () => {
    const result = getRestaurantsByName(mockRestaurants, 'burger');
    const areas = result.map((r) => r.area);
    const expectedOrder = ['tel-aviv', 'hasharon', 'petah-tikva'];
    expect(areas).toEqual(expectedOrder);
  });

  it('returns an empty array when no matches are found', () => {
    const result = getRestaurantsByName(mockRestaurants, 'pasta');
    expect(result).toEqual([]);
  });

  it('ignores multiple spaces between words', () => {
    const result = getRestaurantsByName(mockRestaurants, '   burger   sushi  ');
    const names = result.map((r) => r.name);
    expect(names).toEqual(expect.arrayContaining(['Sushi Place', 'Burger Bar', 'burger king', 'Burger Joint']));
  });

  it('ignores dashes and quotes in input', () => {
    const result = getRestaurantsByName(mockRestaurants, 'burger king');
    const names = result.map((r) => r.name);
    expect(names).toContain('burger king');
  });

  it('ignores short words when the search has longer ones', () => {
    const result = getRestaurantsByName(mockRestaurants, 'a link to sushi in wolt?');
    expect(result.map((r) => r.name)).toEqual(['Sushi Place']);
  });

  it('keeps short words when the whole search is short', () => {
    const result = getRestaurantsByName(mockRestaurants, 'ki');
    expect(result.map((r) => r.name)).toEqual(['burger king']);
  });

  it('ranks restaurants matching more search words first', () => {
    const result = getRestaurantsByName(mockRestaurants, 'burger king');
    expect(result[0].name).toEqual('burger king');
  });

  it('finds a restaurant by its wolt link', () => {
    const result = getRestaurantsByName(mockRestaurants, 'https://wolt.com/he/isr/petah-tikva/restaurant/burger-king-pt?utm=1');
    expect(result.map((r) => r.name)).toEqual(['burger king']);
  });

  describe('spelling differences', () => {
    const named = (...names: string[]) => names.map((name) => ({ name, area: 'tel-aviv', slug: name }) as WoltRestaurant);
    const restaurants = named("McDonald's® Sarona", 'Ha׳Bourekas', 'Café Noir', 'Burger Bar', 'Vivino | Tel Aviv', 'Joya', 'Shawarma Dabush');

    test.each([
      { case: 'a curly apostrophe', search: 'mcdonald’s', expected: "McDonald's® Sarona" },
      { case: 'a Hebrew apostrophe', search: 'mcdonald׳s', expected: "McDonald's® Sarona" },
      { case: 'a straight apostrophe for a Hebrew one', search: "ha'bourekas", expected: 'Ha׳Bourekas' },
      { case: 'a missing accent', search: 'cafe', expected: 'Café Noir' },
      { case: 'an extra accent', search: 'cafè', expected: 'Café Noir' },
      { case: 'a missing space', search: 'burgerbar', expected: 'Burger Bar' },
      { case: 'a missing letter', search: 'vivno', expected: 'Vivino | Tel Aviv' },
      { case: 'swapped letters', search: 'vivion', expected: 'Vivino | Tel Aviv' },
      { case: 'two typos in a long word', search: 'shwarmma', expected: 'Shawarma Dabush' },
    ])('should find a name despite $case', ({ search, expected }) => {
      expect(getRestaurantsByName(restaurants, search).map((r) => r.name)).toEqual([expected]);
    });

    test.each([
      { case: 'short words', search: 'soya' },
      { case: 'a different first letter', search: 'nivino' },
      { case: 'words that are too different', search: 'vivaldi' },
    ])('should not guess for $case', ({ search }) => {
      expect(getRestaurantsByName(restaurants, search)).toEqual([]);
    });

    it('should not add similar names when the word itself exists', () => {
      expect(getRestaurantsByName(named('Pizza Roma', 'Pizzo'), 'pizza').map((r) => r.name)).toEqual(['Pizza Roma']);
    });
  });

  it('should show restaurants missing from the latest list after the listed ones', () => {
    const restaurants = [
      { name: 'Burger A', area: 'tel-aviv', isMissing: true },
      { name: 'Burger B', area: 'petah-tikva' },
    ] as WoltRestaurant[];

    expect(getRestaurantsByName(restaurants, 'burger').map((r) => r.name)).toEqual(['Burger B', 'Burger A']);
  });

  it('should put names closest to the whole search first', () => {
    const names = ['Best Pizza Hut Style', 'Hut Of Pizza', 'Pizza Hut Express', 'Just Pizza', 'Pizza Hut | Netanya'];
    const restaurants = names.map((name) => ({ name, area: 'tel-aviv' }) as WoltRestaurant);

    expect(getRestaurantsByName(restaurants, 'pizza hut').map((r) => r.name)).toEqual(['Pizza Hut | Netanya', 'Pizza Hut Express', 'Best Pizza Hut Style', 'Hut Of Pizza', 'Just Pizza']);
  });
});

describe('parseWoltLink()', () => {
  test.each([
    { text: 'https://wolt.com/he/isr/haifa/restaurant/joya-haifa?utm=1', expected: { area: 'haifa', slug: 'joya-haifa' } },
    { text: 'בואו נזמין https://wolt.com/isr/tel-aviv/venue/joya', expected: { area: 'tel-aviv', slug: 'joya' } },
    { text: 'https://wolt.com/en/fin/helsinki/restaurant/joya', expected: null },
    { text: 'joya', expected: null },
  ])('should parse $text', ({ text, expected }) => {
    expect(parseWoltLink(text)).toEqual(expected);
  });
});
