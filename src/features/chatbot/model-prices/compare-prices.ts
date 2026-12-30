import type { PriceRates } from '@shared/ai';

const MAX_CHANGE_RATIO = 3;

const RATE_LABELS: Readonly<Record<keyof PriceRates, string>> = {
  input: 'in',
  output: 'out',
  cachedInput: 'cached in',
  cacheWrite: 'cache write',
  perMinute: 'per minute',
  perCall: 'per call',
};

const RATE_NAMES: ReadonlyArray<keyof PriceRates> = ['input', 'output', 'cachedInput', 'cacheWrite', 'perMinute', 'perCall'];

// missing = a rate we use is no longer on the page. suspicious = too big a change to apply without asking.
export type PriceStatus = 'unchanged' | 'changed' | 'suspicious' | 'missing';

function isSuspicious(current: number | undefined, live: number | undefined): boolean {
  if (live === undefined || live === current) return false;
  if (live === 0) return true;
  return current !== undefined && (live > current * MAX_CHANGE_RATIO || live * MAX_CHANGE_RATIO < current);
}

export function comparePrice(current: PriceRates, live: PriceRates): PriceStatus {
  if (!Object.keys(live).length || RATE_NAMES.some((name) => current[name] !== undefined && live[name] === undefined)) return 'missing';
  if (RATE_NAMES.some((name) => isSuspicious(current[name], live[name]))) return 'suspicious';
  return RATE_NAMES.some((name) => current[name] !== live[name]) ? 'changed' : 'unchanged';
}

const formatRate = (rate: number | undefined): string => (rate === undefined ? 'none' : `$${rate}`);

export function describeChange(model: string, current: PriceRates, live: PriceRates): string {
  const changes = RATE_NAMES.filter((name) => current[name] !== live[name]).map((name) => `    ${RATE_LABELS[name]}: ${formatRate(current[name])} → ${formatRate(live[name])}`);
  return [`• ${model}`, ...changes].join('\n');
}
