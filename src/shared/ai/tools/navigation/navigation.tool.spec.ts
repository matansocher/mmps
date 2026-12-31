import { searchPlaces } from '@services/google-places';
import type { Place } from '@services/google-places';
import { navigationTool } from './navigation.tool';

vi.mock('@services/google-places', () => ({ searchPlaces: vi.fn() }));

const DESTINATION = 'רוטשילד 14 תל אביב';
const ENCODED_DESTINATION = encodeURIComponent(DESTINATION);
const PLACE: Place = { placeId: 'p1', name: 'שדרות רוטשילד 14', address: 'שדרות רוטשילד 14, תל אביב-יפו', lat: 32.0629, lng: 34.7706, mapsUrl: 'https://maps.google.com/?cid=1' };
const TEXT_FALLBACK = {
  verified: false,
  matches: [
    {
      name: DESTINATION,
      wazeUrl: `https://waze.com/ul?q=${ENCODED_DESTINATION}&navigate=yes`,
      googleMapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${ENCODED_DESTINATION}&travelmode=driving`,
    },
  ],
};

async function run() {
  return JSON.parse(String(await navigationTool.invoke({ destination: DESTINATION, languageCode: 'he' })));
}

describe('navigationTool', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('returns links to the coordinates of the place it found', async () => {
    vi.mocked(searchPlaces).mockResolvedValue([PLACE]);

    expect(await run()).toEqual({
      verified: true,
      matches: [
        {
          name: PLACE.name,
          address: PLACE.address,
          wazeUrl: 'https://waze.com/ul?ll=32.0629,34.7706&navigate=yes',
          googleMapsUrl: 'https://www.google.com/maps/dir/?api=1&destination=32.0629,34.7706&travelmode=driving',
        },
      ],
    });
    expect(searchPlaces).toHaveBeenCalledWith(DESTINATION, { maxResults: 3, languageCode: 'he' });
  });

  it.each([
    { description: 'nothing is found', places: [] },
    { description: 'the place has no coordinates', places: [{ ...PLACE, lat: undefined, lng: undefined }] },
  ])('falls back to text links when $description', async ({ places }) => {
    vi.mocked(searchPlaces).mockResolvedValue(places);

    expect(await run()).toEqual(TEXT_FALLBACK);
  });

  it('falls back to text links when the lookup fails', async () => {
    vi.mocked(searchPlaces).mockRejectedValue(new Error('GOOGLE_PLACES_API_KEY is not configured'));

    expect(await run()).toEqual(TEXT_FALLBACK);
  });
});
