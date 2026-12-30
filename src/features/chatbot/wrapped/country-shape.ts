import type { Country } from '@shared/worldly';

const BOX_SIZE = 100;
const PADDING = 6;

type Point = readonly [number, number];

function getRings({ geometry }: Country): number[][][] {
  if (!geometry) return [];
  // GeoJSON: a Polygon is a list of rings, a MultiPolygon is a list of polygons
  if (geometry.type === 'MultiPolygon') return (geometry.coordinates as number[][][][]).flat();
  return geometry.coordinates as number[][][];
}

export function buildCountryShape(country: Country): string | null {
  const rings = getRings(country);
  const lons = rings.flat().map(([lon]) => lon);
  if (!lons.length) return null;

  // Countries such as Fiji sit on both sides of the 180° line
  const crossesDateLine = Math.max(...lons) - Math.min(...lons) > 180;
  const lonScale = Math.cos((country.lat * Math.PI) / 180);
  const project = ([lon, lat]: number[]): Point => [(crossesDateLine && lon < 0 ? lon + 360 : lon) * lonScale, -lat];

  const projected = rings.map((ring) => ring.map(project));
  const xs = projected.flat().map(([x]) => x);
  const ys = projected.flat().map(([, y]) => y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = (BOX_SIZE - PADDING * 2) / Math.max(maxX - minX, maxY - minY);
  const toBox = ([x, y]: Point) => `${((x - (minX + maxX) / 2) * scale + BOX_SIZE / 2).toFixed(1)} ${((y - (minY + maxY) / 2) * scale + BOX_SIZE / 2).toFixed(1)}`;

  return projected.map((ring) => `M${ring.map(toBox).join('L')}Z`).join('');
}
