import axios from 'axios';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { DEFAULT_TIMEZONE } from '@core/config';
import { getErrorMessage, Logger } from '@core/utils';
import { getCardRequirement } from './card-requirement';
import { CONFIG_TIMEOUT_MS, MAX_RESTAURANTS, REQUEST_TIMEOUT_MS, TABIT_API_URL, TABIT_BOOKING_CONFIG_URL, TABIT_BOOKING_URL } from './constants';
import { getServiceTimestamp } from './service-time';
import type { CardRequirement, TabitBookingConfig, TabitOrganization, TabitRestaurant, TabitSearchResponse, TabitTable, TabitTimeSlot, TableRequest, TableStatus } from './types';

const logger = new Logger('tabit');

async function searchOrganizations(name: string, request?: TableRequest): Promise<readonly TabitOrganization[]> {
  const booking = request && JSON.stringify({ timestamp: fromZonedTime(`${request.date}T${request.time}`, DEFAULT_TIMEZONE).toISOString(), seats_count: String(request.partySize) });
  const { data } = await axios.get<TabitSearchResponse>(`${TABIT_API_URL}/organizations/search`, { params: { q: name, booking }, timeout: REQUEST_TIMEOUT_MS });
  return data?.organizations ?? [];
}

function getTableStatus({ standby, pending }: TabitTimeSlot): TableStatus {
  if (standby) return 'waitlist';
  return pending ? 'needs_approval' : 'available';
}

function toTables(slots: readonly TabitTimeSlot[] = []): TabitTable[] {
  return [...slots].sort((a, b) => a.timestamp.localeCompare(b.timestamp)).map((slot) => ({ time: formatInTimeZone(slot.timestamp, DEFAULT_TIMEZONE, 'HH:mm'), status: getTableStatus(slot) }));
}

// Reads the restaurant's public settings, which doesn't hold a table. A failure only loses the card warning.
async function fetchCardRequirement(restaurantId: string, request: TableRequest): Promise<CardRequirement> {
  try {
    const { data } = await axios.get<TabitBookingConfig>(TABIT_BOOKING_CONFIG_URL, { params: { organization: restaurantId }, timeout: CONFIG_TIMEOUT_MS });
    return getCardRequirement(data, request);
  } catch (err) {
    logger.warn(`Could not read the card settings of ${restaurantId}: ${getErrorMessage(err)}`);
    return 'unknown';
  }
}

// Takes several spellings of one name, since the search doesn't match Hebrew to English.
export async function searchTabitRestaurants(names: readonly string[], request: TableRequest): Promise<TabitRestaurant[]> {
  // A search with a time leaves out restaurants with nothing free, so a plain one finds those.
  const [byName, withTables] = await Promise.all([Promise.all(names.map((name) => searchOrganizations(name))), Promise.all(names.map((name) => searchOrganizations(name, request)))]);
  const tablesById = new Map(withTables.flat().map((organization) => [organization._id, toTables(organization.time_slots)]));
  const organizations = new Map([...withTables.flat(), ...byName.flat()].map((organization) => [organization._id, organization]));

  return Promise.all(
    [...organizations.values()].slice(0, MAX_RESTAURANTS).map(async ({ _id, name, address, city, phone, reservation }) => ({
      id: _id,
      name,
      address,
      city,
      phone,
      onlineBooking: reservation?.method === 'onlineBooking',
      tables: tablesById.get(_id) ?? [],
      creditCard: await fetchCardRequirement(_id, request),
    })),
  );
}

// Link format: https://tabitisrael.co.il/llms.txt. Opening it holds the table for a few minutes.
export function buildTabitBookingLink(restaurantId: string, request: TableRequest): string {
  const params = new URLSearchParams({
    orgId: restaurantId,
    timestamp: getServiceTimestamp(request).toISOString(),
    seats_count: String(request.partySize),
    createReservation: 'true',
    source: 'ai-agent',
  });
  return `${TABIT_BOOKING_URL}?${params}`;
}
