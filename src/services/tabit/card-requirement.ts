import { format, parseISO } from 'date-fns';
import { getServiceDate, getServiceTimestamp, isAfterMidnight } from './service-time';
import type { BookingWindow, BookingWindows, CardRequest, CardRequirement, TabitBookingConfig, TableRequest } from './types';

// A card as a guarantee, a prepayment and a paid deposit. All three need card details.
const CARD_REQUESTS = ['deposit_request', 'advanced_payment_request', 'deposit_payment_request'] as const;

function toMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return (isAfterMidnight(time) ? hours + 24 : hours) * 60 + minutes;
}

function findWindow(windows: BookingWindows | undefined, request: TableRequest): BookingWindow | undefined {
  const byDay = new Map(windows ?? []);
  const day = format(parseISO(getServiceDate(request)), 'EEE').toLowerCase();
  const time = toMinutes(request.time);
  return (byDay.get(day) ?? byDay.get('default'))?.map(([, window]) => window).find(({ from, to }) => from && to && toMinutes(from) <= time && time <= toMinutes(to));
}

function checkRequest(base: CardRequest | undefined, override: CardRequest | undefined, isSpecialDay: boolean, partySize: number): CardRequirement {
  const { enabled, min_group_size: minPartySize } = { ...base, ...override };
  // A special day can ask for a card while the everyday setting is off. Tabit doesn't show which one wins.
  if (!enabled) return isSpecialDay && override?.min_group_size ? 'unknown' : 'not_required';
  // On, but without a party size: it isn't clear whether that means everyone or no one.
  if (!minPartySize) return 'unknown';
  return partySize >= minPartySize ? 'required' : 'not_required';
}

// Follows how Tabit's booking page picks the settings: a special day first, then the day and hour, then the general ones.
export function getCardRequirement(config: TabitBookingConfig, request: TableRequest): CardRequirement {
  if (!config.future_reservation) return 'unknown';

  const timestamp = getServiceTimestamp(request);
  const specialDay = config.occasions?.find(
    ({ reservation_details: details, occasion_details: occasion }) =>
      occasion?.config?.online_booking && details && new Date(details.reserved_from) <= timestamp && timestamp < new Date(details.reserved_until),
  );
  const specialWindow = findWindow(specialDay?.occasion_details?.config?.online_booking?.booking_windows, request);
  const window = specialWindow ?? findWindow(config.booking_windows, request);

  const results = CARD_REQUESTS.map((key) => checkRequest(config.future_reservation?.[key], window?.[key], Boolean(specialWindow), request.partySize));
  if (results.includes('required')) return 'required';
  return results.includes('unknown') ? 'unknown' : 'not_required';
}
