import { CHAT_MODEL, IMAGE_GENERATION_MODEL, TRANSCRIPTION_MODEL } from '@services/openai/constants';
import type { PriceRates } from '@shared/ai';
import { WEB_SEARCH_PRICE_KEY } from '@shared/ai';

const STANDARD_TABLE_HEADING = '### Standard pricing data';

// The page names the speed of the tables that follow on a line of its own, e.g. "Batch".
const SPEED_LINE = /^(Standard|Fast|Ultrafast|Batch|Flex|Priority)$/;

type Row = {
  readonly heading: string;
  readonly speed: string;
  readonly cells: Readonly<Record<string, string>>; // keyed by lowercase column name
};

const splitCells = (line: string): string[] =>
  line
    .split('|')
    .slice(1, -1)
    .map((cell) => cell.trim());

function parseRows(markdown: string): Row[] {
  const rows: Row[] = [];
  let heading = '';
  let speed = '';
  let columns: string[] | undefined;
  for (const line of markdown.split('\n').map((text) => text.trim())) {
    if (!line.startsWith('|')) {
      columns = undefined;
      if (line.startsWith('#')) heading = line;
      if (SPEED_LINE.test(line)) speed = line;
      continue;
    }
    const cells = splitCells(line);
    if (!columns) {
      columns = cells.map((cell) => cell.toLowerCase().replace(/^short context /, ''));
      continue;
    }
    rows.push({ heading, speed, cells: Object.fromEntries(columns.map((column, index) => [column, cells[index] ?? ''])) });
  }
  return rows;
}

// "$0.0045 / minute" → 0.0045. An unavailable price ("-") → undefined.
function parsePrice(cell: string | undefined, unit = ''): number | undefined {
  const match = /^\$([\d,]*\.?\d+)(.*)$/.exec(cell ?? '');
  if (!match || !match[2].trim().startsWith(unit)) return undefined;
  return Number(match[1].replace(/,/g, ''));
}

function withoutMissing(rates: PriceRates): PriceRates {
  return Object.fromEntries(Object.entries(rates).filter(([, rate]) => rate !== undefined));
}

function parseChatRates(rows: Row[], model: string): PriceRates {
  // The other speeds list the same models at rates we aren't billed. Qualifiers like "gpt-5.5 (<272K context length)" are dropped.
  const cells = rows.find((row) => row.heading === STANDARD_TABLE_HEADING && row.cells.model?.replace(/\s*\(.*\)$/, '') === model)?.cells;
  return { input: parsePrice(cells?.input), output: parsePrice(cells?.output), cachedInput: parsePrice(cells?.['cached input']), cacheWrite: parsePrice(cells?.['30m write']) };
}

function parseImageRates(rows: Row[], model: string): PriceRates {
  const findModality = (modality: string) => rows.find(({ speed, cells }) => speed === 'Standard' && cells.model === model && cells.modality === modality)?.cells;
  return { input: parsePrice(findModality('Text')?.input), output: parsePrice(findModality('Image')?.output) };
}

function parseTranscriptionRates(rows: Row[], model: string): PriceRates {
  return { perMinute: parsePrice(rows.find(({ cells }) => cells.model === model)?.cells['estimated cost'], '/ minute') };
}

function parseWebSearchRates(rows: Row[]): PriceRates {
  const pricePerThousand = parsePrice(rows.find(({ cells }) => cells.tool === 'Web search' && cells.details?.startsWith('Web search (incl'))?.cells.pricing, '/ 1k calls');
  return { perCall: pricePerThousand === undefined ? undefined : pricePerThousand / 1000 };
}

// Reads the prices of everything we're billed for out of the docs markdown. A price that isn't on the page is left out.
export function parseLivePrices(markdown: string): Record<string, PriceRates> {
  const rows = parseRows(markdown);
  return {
    [CHAT_MODEL]: withoutMissing(parseChatRates(rows, CHAT_MODEL)),
    [TRANSCRIPTION_MODEL]: withoutMissing(parseTranscriptionRates(rows, TRANSCRIPTION_MODEL)),
    [IMAGE_GENERATION_MODEL]: withoutMissing(parseImageRates(rows, IMAGE_GENERATION_MODEL)),
    [WEB_SEARCH_PRICE_KEY]: withoutMissing(parseWebSearchRates(rows)),
  };
}
