import axios from 'axios';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import { fetchRestaurantItems, fetchVenueStatuses, searchItems } from './wolt-client';

vi.mock('axios', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('@core/utils', async (importOriginal) => ({ ...(await importOriginal<typeof import('@core/utils')>()), sleep: vi.fn() }));

type ScriptRequest = { readonly url: string; readonly payload?: string };
type WoltAnswer = { readonly status: number; readonly body: unknown };

const POINTS = [
  { lat: 32.1, lon: 34.8 },
  { lat: 32.2, lon: 34.9 },
];

function page(...ids: string[]) {
  return {
    sections: [
      {},
      {
        items: [
          { title: 'banner' },
          ...ids.map((id) => ({ title: id, image: { url: `${id}.jpg` }, unused: 'x', venue: { id, slug: id, online: true, rating: { score: 8, volume: 3 }, unused: 'x' } })),
        ],
      },
    ],
  };
}

describe('wolt client', () => {
  const get = vi.mocked(axios.get);
  const post = vi.mocked(axios.post);

  beforeEach(() => {
    get.mockReset();
    post.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // runs the real Apps Script file, so the bot and the relay can't drift apart
  describe('through scripts/wolt-relay.gs', () => {
    let answerWolt: (request: ScriptRequest) => WoltAnswer;

    beforeEach(() => {
      vi.stubEnv('WOLT_RELAY_URL', 'https://script.google.com/macros/s/id/exec');
      const fetch = (request: ScriptRequest) => {
        const { status, body } = answerWolt(request);
        return { getResponseCode: () => status, getContentText: () => (typeof body === 'string' ? body : JSON.stringify(body)) };
      };
      const script = createContext({
        console: { error: vi.fn() },
        UrlFetchApp: { fetch: (url: string) => fetch({ url }), fetchAll: (requests: ScriptRequest[]) => requests.map(fetch) },
        ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text: string) => ({ setMimeType: () => text }) },
      });
      runInContext(readFileSync(join(__dirname, '../scripts/wolt-relay.gs'), 'utf8'), script);
      get.mockImplementation(async (url: string) => {
        script.event = { parameter: Object.fromEntries(new URL(url).searchParams) };
        return { data: JSON.parse(runInContext('doGet(event)', script)) };
      });
    });

    it('should return the restaurants of each point with only the used fields', async () => {
      answerWolt = ({ url }) => ({ status: 200, body: url.endsWith('?lat=32.1&lon=34.8') ? page('a') : page('b', 'c') });

      const results = await fetchRestaurantItems(POINTS);

      expect(results.map((items) => items?.map((item) => item.venue?.id))).toEqual([['a'], ['b', 'c']]);
      expect(results[0]?.[0]).toEqual({ title: 'a', image: { url: 'a.jpg' }, venue: { id: 'a', slug: 'a', online: true, rating: { score: 8 } } });
      expect(get).toHaveBeenCalledTimes(1);
    });

    it("should pass on Wolt's status when the first point fails, and give up only on a failed extra point", async () => {
      answerWolt = ({ url }) => (url.includes('32.1') ? { status: 429, body: '' } : { status: 200, body: page('b') });
      await expect(fetchRestaurantItems(POINTS)).rejects.toThrow('429');

      answerWolt = ({ url }) => (url.includes('32.2') ? { status: 429, body: '' } : { status: 200, body: page('a') });
      expect((await fetchRestaurantItems(POINTS)).map((items) => items?.length)).toEqual([1, undefined]);
    });

    it('should report a failure when Google cannot reach Wolt', async () => {
      answerWolt = () => {
        throw new Error('Address unavailable');
      };

      await expect(fetchRestaurantItems(POINTS)).rejects.toThrow('status 0');
    });

    it('should search around every point', async () => {
      const payloads: unknown[] = [];
      answerWolt = ({ payload }) => {
        payloads.push(JSON.parse(payload ?? ''));
        return { status: 200, body: page('a') };
      };

      expect((await searchItems("ha'bourekas & co", POINTS)).map((items) => items?.length)).toEqual([1, 1]);
      expect(payloads).toEqual(POINTS.map((point) => ({ q: "ha'bourekas & co", target: 'venues', ...point })));
    });

    it('should return the status of each restaurant in order', async () => {
      answerWolt = ({ url }) => (url.includes('/gone/') ? { status: 404, body: {} } : { status: 200, body: { venue: { id: 'v', name: 'Joya', online: false, more: 1 } } });

      expect(await fetchVenueStatuses(['gone', 'joya'])).toEqual([null, { id: 'v', name: 'Joya', online: false }]);
    });

    it('should still answer a bot that only sends lat and lon', async () => {
      answerWolt = ({ url }) => ({ status: 200, body: { url, ...page('a') } });

      const { data } = await axios.get('https://script.google.com/macros/s/id/exec?lat=32.1&lon=34.8');

      expect(data).toEqual({ url: 'https://restaurant-api.wolt.com/v1/pages/restaurants?lat=32.1&lon=34.8', ...page('a') });
    });
  });

  describe('through a relay that was not updated yet', () => {
    beforeEach(() => {
      vi.stubEnv('WOLT_RELAY_URL', 'https://script.google.com/macros/s/id/exec');
    });

    it('should use its answer for the first point', async () => {
      get.mockResolvedValue({ data: page('a') });

      expect((await fetchRestaurantItems(POINTS)).map((items) => items?.filter((item) => item.venue).length)).toEqual([1, undefined]);
      expect(new URL(get.mock.calls[0][0]).searchParams.get('lat')).toEqual('32.1');
    });

    it('should fail lookups instead of reading an unrelated answer', async () => {
      get.mockResolvedValue({ data: page('a') });

      await expect(searchItems('joya', POINTS)).rejects.toThrow('wolt-relay.gs');
      await expect(fetchVenueStatuses(['joya'])).rejects.toThrow('wolt-relay.gs');
    });
  });

  describe('without a relay', () => {
    beforeEach(() => {
      vi.stubEnv('WOLT_RELAY_URL', '');
    });

    it('should fetch every point, and throw only when the first one fails', async () => {
      get.mockResolvedValueOnce({ data: page('a') }).mockRejectedValueOnce(new Error('429'));
      expect((await fetchRestaurantItems(POINTS)).map((items) => !!items)).toEqual([true, false]);

      get.mockRejectedValueOnce(new Error('429'));
      await expect(fetchRestaurantItems(POINTS)).rejects.toThrow('429');
    });

    it('should search and check statuses on Wolt itself', async () => {
      post.mockResolvedValueOnce({ data: page('a') }).mockRejectedValueOnce(new Error('timeout'));
      expect((await searchItems('joya', POINTS)).map((items) => !!items)).toEqual([true, false]);

      get.mockResolvedValueOnce({ data: { venue: { id: 'v', name: 'Joya', online: true } } }).mockRejectedValueOnce(new Error('404'));
      expect(await fetchVenueStatuses(['joya', 'gone'])).toEqual([{ id: 'v', name: 'Joya', online: true }, null]);
    });
  });
});
