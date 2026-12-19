import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { findPostalCodes } from '@services/israel-postal-code';

const schema = z.object({
  street: z.string().min(1).describe('Street name in Hebrew, without the house number, e.g. "דיזנגוף"'),
  houseNumber: z.number().int().positive().optional().describe('House number, digits only. Drop entrance letters: 5א becomes 5. Omit it if the user did not give one'),
  city: z.string().min(1).optional().describe('City name in Hebrew, e.g. "תל אביב". Omit it if the user did not give one'),
});

async function runner({ street, houseNumber, city }: z.infer<typeof schema>): Promise<string> {
  if (!houseNumber || !city) {
    return JSON.stringify({ success: false, error: 'Both houseNumber and city are required. Ask the user for the missing one' });
  }
  const matches = await findPostalCodes({ street, houseNumber, city });
  if (!matches.length) {
    return JSON.stringify({ success: true, matches: [], message: 'No postal code found for this exact address' });
  }
  return JSON.stringify({ success: true, matches });
}

export const postalCodeTool = tool(runner, {
  name: 'postal_code',
  description: `Find the 7-digit postal code (zip code, מיקוד) of a street address in Israel.
Use it whenever the user asks for the postal code of an Israeli address.
- Needs a street, house number and city. Never guess a missing one (codes differ between cities and along a street): if the conversation doesn't give it, ask for it.
- Always pass the street and city in Hebrew, using their official names; translate them if the user wrote in another language.
- Reply with the postal code and the matched address. If the matched street differs from what the user wrote, point it out.
- If one address has several postal codes, list them all and say it depends on the entrance.
- If nothing is found, retry at most once with another official spelling of the street (e.g. full name instead of surname). Small villages and some streets are missing from the data. Never guess a postal code or give one of a nearby address; suggest checking https://doar.israelpost.co.il/locatezip.`,
  schema,
});
