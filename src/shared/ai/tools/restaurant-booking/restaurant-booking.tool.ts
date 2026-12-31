import { tool } from '@langchain/core/tools';
import { fromZonedTime } from 'date-fns-tz';
import { z } from 'zod';
import { DEFAULT_TIMEZONE } from '@core/config';
import { buildOntopoBookingLink, parseOntopoPageId } from '@services/ontopo';
import { buildTabitBookingLink, searchTabitRestaurants } from '@services/tabit';
import type { TabitRestaurant, TableRequest } from '@services/tabit';
import { getSavedRestaurant, removeSavedRestaurant, saveRestaurant } from '@shared/restaurants';

const TABIT_ID = /^[a-f\d]{24}$/i;

const schema = z.object({
  action: z.enum(['find', 'ontopo_link', 'save', 'forget']).describe('The action to perform'),
  names: z
    .array(z.string().trim().min(1))
    .min(1)
    .max(3)
    .describe('The restaurant name as the user wrote it, then its likely spelling in the other language, e.g. ["קולקטיב", "Collective"]. Only the name: no city, date or "restaurant"'),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe('Calendar date of the table in Israel, "YYYY-MM-DD". For a time after midnight, the date after the evening. Required for find and ontopo_link'),
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional()
    .describe('Time of the table in Israel, 24-hour "HH:mm", e.g. "19:00". Required for find and ontopo_link'),
  partySize: z.number().int().min(1).max(50).optional().describe('How many people, including the user. Never guess it: ask when the user did not say. Required for find and ontopo_link'),
  ontopoUrl: z
    .string()
    .optional()
    .describe('The restaurant page on ontopo.com (https://ontopo.com/he/il/page/...), copied from a web_search result. Required for ontopo_link, and for save of an Ontopo restaurant'),
  tabitId: z.string().optional().describe('The id of the restaurant from a find result. Required for save of a Tabit restaurant'),
  title: z.string().optional().describe('The full name of the restaurant with its branch or city, e.g. "Collective Hod Hasharon". Required for save'),
});

type ToolInput = z.infer<typeof schema>;

function fail(error: string): string {
  return JSON.stringify({ success: false, error });
}

// Returns why the request can't be used, so the model can ask for what is missing.
function parseTableRequest({ date, time, partySize }: ToolInput): TableRequest | string {
  if (!date || !time || !partySize) return 'date, time and partySize are required. Ask the user for whatever is missing';
  const start = fromZonedTime(`${date}T${time}`, DEFAULT_TIMEZONE);
  if (Number.isNaN(start.getTime())) return `${date} is not a real date`;
  if (start <= new Date()) return `${date} ${time} is in the past. Check the date with the user`;
  return { date, time, partySize };
}

function toTabitResult({ id, tables, creditCard, ...restaurant }: TabitRestaurant, request: TableRequest) {
  if (!restaurant.onlineBooking) return { platform: 'tabit', tabitId: id, ...restaurant, note: 'No online booking: the user has to call' };
  return {
    platform: 'tabit',
    tabitId: id,
    ...restaurant,
    requestedTime: tables.find(({ time }) => time === request.time)?.status ?? 'unavailable',
    otherTimes: tables.filter(({ time }) => time !== request.time),
    creditCard,
    bookingLink: buildTabitBookingLink(id, request),
  };
}

function toOntopoResult(pageId: string, title: string | undefined, request: TableRequest) {
  return { platform: 'ontopo', title, availability: 'unknown, the page shows it', creditCard: 'unknown', bookingLink: buildOntopoBookingLink(pageId, request) };
}

async function handleFind(input: ToolInput): Promise<string> {
  const request = parseTableRequest(input);
  if (typeof request === 'string') return fail(request);

  const saved = await getSavedRestaurant(input.names);
  if (saved?.platform === 'ontopo') {
    return JSON.stringify({ success: true, saved: true, request, restaurants: [toOntopoResult(saved.restaurantId, saved.title, request)] });
  }

  const found = await searchTabitRestaurants(input.names, request);
  const savedMatch = found.find(({ id }) => id === saved?.restaurantId);
  const restaurants = savedMatch ? [savedMatch] : found;
  return JSON.stringify({
    success: true,
    saved: Boolean(savedMatch),
    request,
    restaurants: restaurants.map((restaurant) => toTabitResult(restaurant, request)),
    ...(!savedMatch && { ifNoneMatch: 'Not on Tabit. Look for its page on ontopo.com with web_search and continue with ontopo_link' }),
  });
}

function handleOntopoLink(input: ToolInput): string {
  const request = parseTableRequest(input);
  if (typeof request === 'string') return fail(request);
  const pageId = parseOntopoPageId(input.ontopoUrl ?? '');
  if (!pageId) return fail('ontopoUrl must be a restaurant page like https://ontopo.com/he/il/page/12345678');
  return JSON.stringify({ success: true, request, restaurants: [toOntopoResult(pageId, input.title, request)] });
}

async function handleSave({ names, title, ontopoUrl, tabitId }: ToolInput): Promise<string> {
  if (!title) return fail('title is required for save');
  const ontopoPageId = parseOntopoPageId(ontopoUrl ?? '');
  if (ontopoPageId) {
    await saveRestaurant(names, { title, platform: 'ontopo', restaurantId: ontopoPageId });
    return JSON.stringify({ success: true, saved: title });
  }
  if (tabitId && TABIT_ID.test(tabitId)) {
    await saveRestaurant(names, { title, platform: 'tabit', restaurantId: tabitId });
    return JSON.stringify({ success: true, saved: title });
  }
  return fail('Pass the tabitId from a find result or the ontopoUrl of the restaurant');
}

async function handleForget({ names }: ToolInput): Promise<string> {
  const { deletedCount } = await removeSavedRestaurant(names);
  return deletedCount ? JSON.stringify({ success: true }) : fail('No restaurant is saved under this name');
}

// Request errors are thrown on purpose: the agent's retry middleware handles them.
async function runner(input: ToolInput): Promise<string> {
  switch (input.action) {
    case 'find':
      return handleFind(input);
    case 'ontopo_link':
      return handleOntopoLink(input);
    case 'save':
      return handleSave(input);
    case 'forget':
      return handleForget(input);
  }
}

export const restaurantBookingTool = tool(runner, {
  name: 'restaurant_booking',
  description: `Get a link for booking a table at a restaurant or bar in Israel, on Tabit or Ontopo, with the date, time and party size already filled in. Use it when the user asks to book, reserve or check for a table ("תזמין לי מקום ל...").
It never books anything: the user opens the link, adds their details and submits. Never say a table is booked or reserved, and don't ask for confirmation before looking.

Actions:
- find: always start here, also for a restaurant that was booked before. Returns saved restaurants and Tabit matches with the free times around the request.
- ontopo_link: build the link from an Ontopo page.
- save: remember which restaurant a name means, so next time find goes straight to it.
- forget: remove a saved name, when it points to the wrong restaurant.

Flow:
1. If the party size, date or time is missing, ask for it in one short question before calling anything.
2. Call find. The search is loose, so ignore results whose name is not what the user asked for.
3. If nothing fits, call web_search for "<name> <city> ontopo.com", then ontopo_link with the ontopo.com page address it returned. Never make up an address.
4. If neither has it, get the phone number with google_places so the user can call.
5. If several restaurants or branches fit, list them with their city and ask which one.

Reply with the restaurant and city, the day, time and party size, whether that time is free, whether a credit card is needed, and the booking link as a markdown link. For Tabit, "waitlist" and "needs_approval" are not a confirmed table; if the time is not free, offer otherTimes and call find again with the one they pick. For Ontopo, say that the page shows which times are free.
creditCard is for the requested time and party size. "required": warn clearly, before the link, that the restaurant asks for credit card details (💳). "not_required": say no card should be needed. "unknown": say the page will show whether a card is needed. Never ask for or accept card details in the chat.
Once the user confirms it is the right restaurant or says they booked, call save if the result was not saved already. When they say they booked, also offer to add it to the calendar.
Never open Tabit or Ontopo links with browse_url: a Tabit link holds a table.`,
  schema,
});
