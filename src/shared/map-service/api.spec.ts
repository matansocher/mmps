import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { generateMapImage } from './api';
import { fetchBuffer } from './utils/fetch-buffer';
import { latLonToTile } from './utils/lat-lon-to-tile';

vi.mock('./utils/fetch-buffer', () => ({ fetchBuffer: vi.fn() }));

const TILE_SIZE = 16;
const OPTIONS = { lat: 32.0853, lon: 34.7818, zoom: 10, tileSize: TILE_SIZE };

describe('latLonToTile()', () => {
  test.each([
    { case: 'the whole world at zoom 0', lat: 32, lon: 34, zoom: 0, expected: { x: 0, y: 0 } },
    { case: 'the equator and prime meridian', lat: 0, lon: 0, zoom: 1, expected: { x: 1, y: 1 } },
    { case: 'Tel Aviv', lat: 32.0853, lon: 34.7818, zoom: 10, expected: { x: 610, y: 415 } },
    { case: 'the southern and western hemispheres', lat: -33.45, lon: -70.67, zoom: 10, expected: { x: 310, y: 613 } },
  ])('should return the tile for $case', ({ lat, lon, zoom, expected }) => {
    expect(latLonToTile(lat, lon, zoom)).toEqual(expected);
  });
});

describe('generateMapImage()', () => {
  let outputDir: string;
  let tile: Buffer;

  async function getPixel(file: string, x: number, y: number): Promise<number[]> {
    const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
    const offset = (y * info.width + x) * info.channels;
    return [...data.subarray(offset, offset + 3)];
  }

  beforeEach(async () => {
    vi.resetAllMocks();
    outputDir = await mkdtemp(path.join(tmpdir(), 'map-service-'));
    tile = await sharp({ create: { width: TILE_SIZE, height: TILE_SIZE, channels: 3, background: '#0000ff' } })
      .png()
      .toBuffer();
  });

  afterEach(async () => {
    await rm(outputDir, { recursive: true, force: true });
  });

  it('should leave a missing tile blank and place the others in their own cells', async () => {
    const { x, y } = latLonToTile(OPTIONS.lat, OPTIONS.lon, OPTIONS.zoom);
    vi.mocked(fetchBuffer).mockImplementation(async (url) => (url.endsWith(`/${x - 1}/${y - 1}.png`) ? null : tile));

    const file = await generateMapImage(OPTIONS, outputDir, 'map.png');

    expect(fetchBuffer).toHaveBeenCalledTimes(9);
    expect(await getPixel(file, 2, 2)).toEqual([255, 255, 255]);
    expect(await getPixel(file, TILE_SIZE + 2, 2)).toEqual([0, 0, 255]);
  });

  it('should draw the marker at the center only when asked to', async () => {
    vi.mocked(fetchBuffer).mockResolvedValue(tile);
    const center = Math.floor((TILE_SIZE * 3) / 2);

    const plain = await generateMapImage(OPTIONS, outputDir, 'plain.png');
    const marked = await generateMapImage({ ...OPTIONS, addMarker: true }, outputDir, 'marked.png');

    expect(await getPixel(plain, center, center)).toEqual([0, 0, 255]);
    expect(await getPixel(marked, center, center)).toEqual([255, 0, 0]);
  });

  it('should fail rather than produce an empty map when no tile loads', async () => {
    vi.mocked(fetchBuffer).mockResolvedValue(null);

    await expect(generateMapImage(OPTIONS, outputDir, 'map.png')).rejects.toThrow('Failed to fetch any map tiles');
  });
});
