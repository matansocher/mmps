import { unwrapUntrustedContent } from '../agent/untrusted-content';

type ToolOutcome = {
  readonly failed: boolean;
  readonly preview?: string;
};

// Lists the tools return, and how to count them.
const COUNTED_LISTS: Readonly<Record<string, readonly [singular: string, plural: string]>> = {
  departures: ['departure', 'departures'],
  emails: ['email', 'emails'],
  events: ['event', 'events'],
  markets: ['market', 'markets'],
  matches: ['match', 'matches'],
  players: ['player', 'players'],
  posts: ['post', 'posts'],
  reminders: ['reminder', 'reminders'],
  shows: ['show', 'shows'],
  trains: ['train', 'trains'],
};

const LIKELY_RAIN_PERCENT = 50;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// Tools hand over a ToolMessage when the model called them, and their plain result otherwise.
function getToolData(output: unknown): unknown {
  const content = isRecord(output) && 'content' in output ? output.content : output;
  return typeof content === 'string' ? parseJson(unwrapUntrustedContent(content)) : content;
}

function describeWeather(data: Record<string, unknown>): string | undefined {
  if (Array.isArray(data.hourlyForecast)) {
    const rainy = data.hourlyForecast.filter(isRecord).find(({ rainChance }) => parseInt(String(rainChance), 10) >= LIKELY_RAIN_PERCENT);
    return rainy ? `rain likely from ${rainy.time}` : 'no rain expected';
  }
  if (typeof data.temperature !== 'string' || typeof data.condition !== 'string') return undefined;
  return `${data.temperature}, ${data.condition.trim().toLowerCase()}`;
}

function describeList(data: Record<string, unknown>): string | undefined {
  for (const [key, [singular, plural]] of Object.entries(COUNTED_LISTS)) {
    const list = data[key];
    if (Array.isArray(list)) return `${list.length} ${list.length === 1 ? singular : plural}`;
  }
  return undefined;
}

// Only counts and weather readings are shown, never text written by other people.
export function describeToolOutcome(toolName: string, output: unknown): ToolOutcome {
  const data = getToolData(output);
  if (!isRecord(data)) return { failed: false };
  if (data.error || data.success === false) return { failed: true };
  return { failed: false, preview: toolName === 'weather' ? describeWeather(data) : describeList(data) };
}
