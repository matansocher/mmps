import type {
  EventOutcome,
  EventSummary,
  EventWithMarketsResponse,
  MarketSummary,
  MultiOutcomeEventSummary,
  PolymarketEvent,
  PolymarketEventWithMarkets,
  PolymarketMarket,
  PublicSearchResponse,
  SearchEventsResponse,
  TrendingMarketsResponse,
} from './types';
import { buildPolymarketUrl, parseOutcomePrices } from './utils';

const BASE_URL = 'https://gamma-api.polymarket.com/markets';
const EVENTS_URL = 'https://gamma-api.polymarket.com/events';
const SEARCH_URL = 'https://gamma-api.polymarket.com/public-search';
const FETCH_TIMEOUT_MS = 15_000; // native fetch does not inherit the global Axios timeout, so bound it explicitly

function timedFetch(url: string): Promise<Response> {
  return fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
}

// Lets callers tell "it no longer exists" apart from "Polymarket could not answer".
export class PolymarketNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PolymarketNotFoundError';
  }
}

function toLookupError(kind: 'Market' | 'Event', status: number): Error {
  return status === 404 ? new PolymarketNotFoundError(`${kind} not found: ${status}`) : new Error(`${kind} lookup failed: ${status}`);
}

export async function getTrendingMarkets(limit: number = 10): Promise<TrendingMarketsResponse> {
  const params = new URLSearchParams({
    active: 'true',
    closed: 'false',
    limit: limit.toString(),
    order: 'volume24hr',
    ascending: 'false',
  });

  const url = `${BASE_URL}?${params.toString()}`;

  const response = await timedFetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch trending markets: ${response.status}`);
  }

  const markets = (await response.json()) as PolymarketMarket[];

  return {
    markets: markets.map(toMarketSummary),
    fetchedAt: new Date().toISOString(),
  };
}

export async function getMarketBySlug(slug: string): Promise<MarketSummary> {
  const url = `${BASE_URL}/slug/${slug}`;

  const response = await timedFetch(url);
  if (!response.ok) {
    throw toLookupError('Market', response.status);
  }

  const market = (await response.json()) as PolymarketMarket;
  assertReadableMarket(market);
  return toMarketSummary(market);
}

export async function getMarketById(id: string): Promise<MarketSummary> {
  const url = `${BASE_URL}/${id}`;

  const response = await timedFetch(url);
  if (!response.ok) {
    throw toLookupError('Market', response.status);
  }

  const market = (await response.json()) as PolymarketMarket;
  assertReadableMarket(market);
  return toMarketSummary(market);
}

export async function getEventBySlug(slug: string): Promise<EventWithMarketsResponse> {
  const url = `${EVENTS_URL}/slug/${slug}`;

  const response = await timedFetch(url);
  if (!response.ok) {
    throw toLookupError('Event', response.status);
  }

  const event = (await response.json()) as PolymarketEventWithMarkets;

  return {
    event: toEventSummary(event),
    markets: (event.markets || []).map(toMarketSummary),
    fetchedAt: new Date().toISOString(),
  };
}

export async function searchEventsByTag(keyword: string, limit: number = 10): Promise<SearchEventsResponse> {
  const params = new URLSearchParams({
    tag_slug: keyword.toLowerCase(),
    active: 'true',
    closed: 'false',
    limit: limit.toString(),
    order: 'volume24hr',
    ascending: 'false',
  });

  const url = `${EVENTS_URL}?${params.toString()}`;

  const response = await timedFetch(url);
  if (!response.ok) {
    throw new Error(`Failed to search events: ${response.status}`);
  }

  const events = (await response.json()) as PolymarketEvent[];

  return {
    events: events.map(toEventSummary),
    keyword,
    fetchedAt: new Date().toISOString(),
  };
}

export async function searchEvents(query: string, limit: number = 10): Promise<SearchEventsResponse> {
  const params = new URLSearchParams({
    q: query,
    limit_per_type: limit.toString(),
    events_status: 'active',
  });

  const url = `${SEARCH_URL}?${params.toString()}`;

  const response = await timedFetch(url);
  if (!response.ok) {
    throw new Error(`Failed to search events: ${response.status}`);
  }

  const { events } = (await response.json()) as PublicSearchResponse;

  return {
    events: (events || []).map(toEventSummary),
    keyword: query,
    fetchedAt: new Date().toISOString(),
  };
}

export async function getEventOutcomes(slug: string): Promise<MultiOutcomeEventSummary> {
  const url = `${EVENTS_URL}/slug/${slug}`;

  const response = await timedFetch(url);
  if (!response.ok) {
    throw toLookupError('Event', response.status);
  }

  const event = (await response.json()) as PolymarketEventWithMarkets;
  assertReadableEvent(event);
  return toMultiOutcomeEventSummary(event);
}

function assertReadableMarket(market: PolymarketMarket): void {
  if (typeof market?.closed !== 'boolean') {
    throw new Error('Invalid Polymarket market response: the closed flag is missing');
  }
}

// Subscriptions of events without open outcomes are deleted as ended, so a response that does not clearly say so must fail instead.
function assertReadableEvent(event: PolymarketEventWithMarkets): void {
  if (typeof event?.closed !== 'boolean' || !Array.isArray(event.markets)) {
    throw new Error('Invalid Polymarket event response: the closed flag or the markets are missing');
  }
  if (event.closed) {
    return;
  }
  const everyMarketClosed = event.markets.length > 0 && event.markets.every((market) => market.closed === true);
  if (!everyMarketClosed && !event.markets.some(isOpenWithPrice)) {
    throw new Error(`Polymarket event ${event.slug} is open but has no outcomes with prices`);
  }
}

// Multi-outcome events ship unresolved placeholder markets ("Team A", "Other") that are inactive with a flat 50/50 price
function isOpenWithPrice(market: PolymarketMarket): boolean {
  return market.active && !market.closed && Boolean(market.outcomePrices);
}

function toMultiOutcomeEventSummary(event: PolymarketEventWithMarkets): MultiOutcomeEventSummary {
  const outcomes: EventOutcome[] = (event.markets || [])
    .filter(isOpenWithPrice)
    .map((market) => {
      const { yesPrice } = parseOutcomePrices(market.outcomePrices);
      return {
        outcome: market.groupItemTitle || market.question,
        probability: yesPrice,
        oneDayPriceChange: market.oneDayPriceChange ?? null,
        marketSlug: market.slug,
      };
    })
    .sort((a, b) => b.probability - a.probability);

  return {
    id: event.id,
    title: event.title,
    slug: event.slug,
    volume24hr: event.volume24hr,
    active: event.active,
    closed: event.closed,
    negRisk: Boolean(event.negRisk),
    outcomes,
    polymarketUrl: buildPolymarketUrl(event.slug),
  };
}

function toMarketSummary(market: PolymarketMarket): MarketSummary {
  const { yesPrice, noPrice } = parseOutcomePrices(market.outcomePrices);

  return {
    id: market.id,
    slug: market.slug,
    question: market.question,
    yesPrice,
    noPrice,
    volume24hr: market.volume24hr,
    oneDayPriceChange: market.oneDayPriceChange ?? null,
    endDate: market.endDate,
    active: market.active,
    closed: market.closed,
    polymarketUrl: buildPolymarketUrl(market.slug),
  };
}

function toEventSummary(event: PolymarketEvent): EventSummary {
  return {
    id: event.id,
    title: event.title,
    slug: event.slug,
    volume24hr: event.volume24hr,
    active: event.active,
    closed: event.closed,
    endDate: event.endDate ?? null,
    polymarketUrl: buildPolymarketUrl(event.slug),
  };
}
