import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { getErrorMessage, Logger } from '@core/utils';
import { searchPlaces } from '@services/google-places';

const logger = new Logger('navigation:tool');

const MAX_MATCHES = 3;

const schema = z.object({
  destination: z.string().describe('Where to navigate to: an address, business or landmark, with the city when known, e.g. "רוטשילד 14 תל אביב"'),
  languageCode: z.string().optional().describe('Language for names and addresses, e.g. "he" or "en". Match the language of the user request'),
});

// Universal https links: they open the app when it is installed and the browser otherwise.
// Telegram doesn't support custom schemes such as waze:// in links.
function buildLinks(wazeTarget: string, googleMapsDestination: string) {
  return {
    wazeUrl: `https://waze.com/ul?${wazeTarget}&navigate=yes`,
    googleMapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${googleMapsDestination}&travelmode=driving`,
  };
}

async function findMatches(destination: string, languageCode?: string) {
  try {
    const places = await searchPlaces(destination, { maxResults: MAX_MATCHES, languageCode });
    return places.filter(({ lat, lng }) => lat !== undefined && lng !== undefined).map(({ name, address, lat, lng }) => ({ name, address, ...buildLinks(`ll=${lat},${lng}`, `${lat},${lng}`) }));
  } catch (err) {
    logger.warn(`Could not look up "${destination}": ${getErrorMessage(err)}`);
    return [];
  }
}

async function runner({ destination, languageCode }: z.infer<typeof schema>): Promise<string> {
  const matches = await findMatches(destination, languageCode);
  if (matches.length) {
    return JSON.stringify({ verified: true, matches });
  }
  const query = encodeURIComponent(destination);
  return JSON.stringify({ verified: false, matches: [{ name: destination, ...buildLinks(`q=${query}`, query) }] });
}

export const navigationTool = tool(runner, {
  name: 'navigation',
  description: `Get Waze and Google Maps links that start driving navigation to a destination from the user's current location.
Use it whenever the user wants to navigate, drive or get directions somewhere, e.g. "תנווט לרחוב רוטשילד 14 בתל אביב", "בוא ניסע ל...", "איך מגיעים ל...", "navigate to...", "take me to...". Never write navigation links yourself. For train or light rail trips use the rail tools instead.
- It looks the destination up itself, so don't call google_places first. If the destination is something from the conversation (e.g. a calendar event), pass its address.
- If there is no destination, ask where to.
- If one match clearly fits, use only that one. If several plausibly fit and it matters which, list them briefly and ask the user to pick.
- The lookup is fuzzy. If the address is in a different city than the user asked for, or is clearly a different place, reply only with what you found and a question whether that is the one. Leave the links out until the user confirms.
- Otherwise reply with the place name and address, then both links as markdown on one line, with the URLs copied exactly: [🚙 Waze](wazeUrl) · [🗺️ Google Maps](googleMapsUrl). Add nothing else.
- When verified is false the exact location wasn't found and the links only search for the text. Say so in a few words.`,
  schema,
});
