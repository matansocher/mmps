import type { TelegramBotConfig } from '@services/telegram';

export const BOT_CONFIG = {
  id: 'WOLT',
  name: 'Wolt Bot 🍔',
  token: 'WOLT_TELEGRAM_BOT_TOKEN',
  // a search can wait tens of seconds for the restaurants list - it must not hold up other users
  concurrentUpdates: true,
  commands: {
    START: { command: '/start', description: 'התחל מהתחלה' },
    LIST: { command: '/list', description: '🩵 רשימת ההתראות הפתוחות 🩵' },
    CONTACT: { command: '/contact', description: '📬 צור קשר 📬' },
  },
} satisfies TelegramBotConfig;

export const INLINE_KEYBOARD_SEPARATOR = ' - ';

export const MAX_NUM_OF_SUBSCRIPTIONS_PER_USER = 6;
export const MAX_NUM_OF_RESTAURANTS_TO_SHOW = 7;
export const SEARCH_RESULTS_TTL_MS = 60 * 60 * 1000;
export const SUBSCRIPTION_EXPIRATION_HOURS = 4;
export const SUBSCRIPTION_EXTENSION_HOURS = [1, 4];

export const SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS: Record<string, number> = {
  FAST: 60 / 2,
  MEDIUM: 60,
  SLOW: 60 * 2,
  IDLE: 60 * 15,
};

// must stay below the fastest refresh option, or every other tick finds the list still fresh and skips it
export const TOO_OLD_LIST_THRESHOLD_MS = 25_000;
// searches can be answered from an older list while a fresh one loads in the background
export const STALE_LIST_MAX_AGE_MS = 15 * 60 * 1000;
// how old the list can get while nobody waits for an alert
export const WARM_LIST_MAX_AGE_MS = 5 * 60 * 1000;
// the extra points are most of the requests to Wolt. Subscribed restaurants around them are checked one by one in between
export const EXTRA_POINTS_REFRESH_INTERVAL_MS = 5 * 60 * 1000;
// how long an open/closed status is trusted without a new one - more than the time between two refreshes of the extra points
export const KNOWN_STATUS_MAX_AGE_MS = 8 * 60 * 1000;
// the relay accepts up to 20 per request
export const MAX_STATUS_CHECKS_PER_TICK = 20;
// how long a restaurant that Wolt stopped listing can still be found
export const KNOWN_RESTAURANT_RETENTION_MS = 14 * 24 * 60 * 60 * 1000;
export const KNOWN_RESTAURANT_SAVE_INTERVAL_MS = 12 * 60 * 60 * 1000;

export const MIN_HOUR_TO_ALERT_USER = 8;
export const MAX_HOUR_TO_ALERT_USER = 1;

// The restaurants endpoint returns 1-3MB per city and answers bursts with 429s. When routed through
// WOLT_RELAY_URL (a free Google Apps Script web app) the relay also serializes concurrent invocations, so
// fanning out all cities at once queues them up until they exceed the global 30s axios timeout. Fetch the
// cities in small batches instead, and give relay requests extra headroom over the global timeout.
export const MAX_CONCURRENT_RESTAURANTS_REQUESTS = 2;
export const DELAY_BETWEEN_RESTAURANTS_BATCHES_MS = 500;
export const RELAY_REQUEST_TIMEOUT_MS = 45_000;

// A city can fail on a transient 429/timeout while the rest succeed. Rather than silently dropping it from
// that refresh, retry only the failed cities a few times with a growing backoff so we don't miss cities.
export const MAX_CITY_FETCH_RETRIES = 2;
export const DELAY_BETWEEN_CITY_RETRIES_MS = 1500;

export const FAILED_REFRESHES_TO_NOTIFY = 3;
export const LIST_DROP_RATIO_TO_NOTIFY = 0.7;
export const LIST_DROP_NOTIFY_INTERVAL_MS = 6 * 60 * 60 * 1000;

// a user is waiting for the answer, or the next alerts are
export const LIVE_LOOKUP_TIMEOUT_MS = 15_000;
// after a tap on a restaurant - past this the answer relies on the last known status
export const TAP_STATUS_TIMEOUT_MS = 6_000;

export const CITIES_BASE_URL = 'https://restaurant-api.wolt.com/v1/cities';
export const RESTAURANTS_BASE_URL = 'https://restaurant-api.wolt.com/v1/pages/restaurants';
export const SEARCH_BASE_URL = 'https://restaurant-api.wolt.com/v1/pages/search';
export const VENUE_BASE_URL = 'https://consumer-api.wolt.com/order-xp/web/v1/venue/slug';
export const RESTAURANT_LINK_BASE_URL = 'https://wolt.com/he/isr/{area}/restaurant/{slug}';

// the order of this array is important, this will determine the order of multiple results in restaurants search
// lat and lon are Wolt's own city centers, kept here so a city can't disappear when Wolt's cities list fails to load or changes.
// Wolt lists only the restaurants that deliver to the requested point, so the extra points cover the towns around each center
export const SUPPORTED_CITIES = [
  {
    areaSlug: 'tel-aviv',
    lat: 32.087236876497585,
    lon: 34.78698525756491,
    extraPoints: [
      { lat: 32.05, lon: 34.755 }, // Jaffa
      { lat: 32.08, lon: 34.815 }, // Ramat Gan
      { lat: 32.165, lon: 34.84 }, // Herzliya
      { lat: 32.115, lon: 34.8 }, // Ramat Aviv
      { lat: 32.143, lon: 34.84 }, // Ramat Hasharon
    ],
  },
  {
    areaSlug: 'hasharon',
    lat: 32.25023375397211,
    lon: 34.930956888338926,
    extraPoints: [
      { lat: 32.325, lon: 34.855 }, // Netanya
      { lat: 32.184, lon: 34.871 }, // Ra'anana
      { lat: 32.178, lon: 34.907 }, // Kfar Saba
      { lat: 32.15, lon: 34.89 }, // Hod Hasharon
    ],
  },
  {
    areaSlug: 'petah-tikva',
    lat: 32.08889061990374,
    lon: 34.886085765343694,
    extraPoints: [{ lat: 32.06, lon: 34.86 }], // Kiryat Ono
  },
];
export const CITIES_SLUGS_SUPPORTED = SUPPORTED_CITIES.map(({ areaSlug }) => areaSlug);
// acre-nahariya-area - Acre - Nahariya Area
// afula-emek-yizrael-area - Afula & Emek Yizrael area
// ashdod-and-lachish-area - Ashdod and Lachish Area
// ashkelon - Ashkelon
// beer-sheva - Beer Sheva
// beit-shemesh-area - Beit Shemesh Area
// eilat - Eilat
// haifa - Haifa & HaKrayot
// hasharon - Hasharon area
// jerusalem - Jerusalem
// karmiel-area - Karmiel area
// kiryat-shmona-area - Kiryat Shmona area
// maalot-tarshiha-area - Ma'alot Tarshiha Area
// mevaseret-zion-area - Mevaseret Zion Area
// modiin - Modi'in
// nazareth---nof-hagalil-area - Nazareth - Nof Hagalil area
// netivot-sderot-area - Netivot - Sderot area
// pardes-hanna - Pardes Hanna - Hadera area
// petah-tikva - Petah Tikva
// rishon-lezion-hashfela-area - Rishon Lezion & Hashfela area
// rosh-pinna---zefat-area - Rosh Pinna - Zefat area
// tiberias-area - Tiberias Area
// tel-aviv - TLV - Herzliya area
// yokneam - Yokneam - Tivon area

export const HOUR_OF_DAY_TO_REFRESH_MAP: Readonly<Record<number, number>> = {
  0: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.SLOW,
  1: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.SLOW,
  2: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.SLOW,
  3: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.SLOW,

  4: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.IDLE,
  5: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.IDLE,
  6: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.IDLE,
  7: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.IDLE,
  8: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.IDLE,
  9: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.IDLE,
  10: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.IDLE,

  11: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.FAST,
  12: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.FAST,
  13: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.FAST,
  14: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.FAST,
  15: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.FAST,

  16: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.MEDIUM,
  17: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.MEDIUM,

  18: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.FAST,
  19: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.FAST,
  20: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.FAST,
  21: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.FAST,
  22: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.FAST,
  23: SECONDS_BETWEEN_RESTAURANTS_REFRESH_OPTIONS.FAST,
};

export enum BOT_ACTIONS {
  ADD = 'add',
  REMOVE = 'remove',
  EXTEND = 'extend',
  CHANGE_PAGE = 'change_page',
}

export const ANALYTIC_EVENT_NAMES = {
  START: 'START',
  CONTACT: 'CONTACT',
  LIST: 'LIST',
  SEARCH: 'SEARCH',
  SUBSCRIBE: 'SUBSCRIBE',
  UNSUBSCRIBE: 'UNSUBSCRIBE',
  EXTEND: 'EXTEND',
  SUBSCRIPTION_FULFILLED: 'SUBSCRIPTION_FULFILLED',
  SUBSCRIPTION_FAILED: 'SUBSCRIPTION_FAILED',
  ALERT_SUBSCRIPTION_FAILED: 'ALERT_SUBSCRIPTION_FAILED',
  CLEAN_EXPIRED_SUBSCRIPTION_FAILED: 'CLEAN_EXPIRED_SUBSCRIPTION_FAILED',
  CHANGE_PAGE: 'CHANGE_PAGE',
  REFRESH_FAILED: 'REFRESH_FAILED',
  RESTAURANTS_DROPPED: 'RESTAURANTS_DROPPED',
  ERROR: 'ERROR',
};
