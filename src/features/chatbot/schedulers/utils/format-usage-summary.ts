import { formatInTimeZone } from 'date-fns-tz';
import { DEFAULT_TIMEZONE } from '@core/config';
import { formatNumber, getDateString } from '@core/utils';
import type { UsageAggregateRow } from '@shared/ai';

export const USAGE_WEEK_DAYS = 7;
export const USAGE_PREVIOUS_WEEKS = 3;
const MAX_FEATURES_PER_BOT = 5;

// Keyed by the first part of a usage source: 'chatbot-email-cleanup' is the "Email cleanup" feature of the Chatbot.
// Sources of no listed bot (e.g. 'web-search') get a line of their own.
const BOT_TITLES: Record<string, string> = {
  chatbot: '🤖 Chatbot',
  chilli: '🐱 Chilli',
  learner: '📚 Learner',
  rail: '🚆 Rail',
  wolt: '🍔 Wolt',
};

// Features whose source doesn't read well on its own. 'chatbot' and 'chatbot-secretary' are records from before usage was tagged by feature.
const FEATURE_LABELS: Record<string, string> = {
  chatbot: 'Untagged',
  'chatbot-chat': 'Your chats',
  'chatbot-secretary': 'Secretary (untagged)',
  rail: 'Chats',
};

type FeatureUsage = {
  readonly label: string;
  readonly cost: number;
  readonly runs: number;
  readonly previousAvgCost: number;
};

type BotUsage = {
  readonly title: string;
  readonly cost: number;
  readonly previousAvgCost: number;
  readonly features: readonly FeatureUsage[]; // most expensive first
};

function sumBy<T>(items: readonly T[], getValue: (item: T) => number): number {
  return items.reduce((sum, item) => sum + getValue(item), 0);
}

// 'whatsapp-idea-lookup' → 'WhatsApp idea lookup'
function humanize(name: string): string {
  const text = name.replaceAll('-', ' ').replace('whatsapp', 'WhatsApp');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function describeSource(source: string): { readonly title: string; readonly label: string } {
  const [bot, ...feature] = source.split('-');
  const title = BOT_TITLES[bot];
  if (!title) return { title: `✨ ${humanize(source)}`, label: humanize(source) };
  return { title, label: FEATURE_LABELS[source] ?? humanize(feature.join('-') || bot) };
}

function groupByBot(rows: readonly UsageAggregateRow[], weekStartDay: string): BotUsage[] {
  const featuresByBot = new Map<string, FeatureUsage[]>();
  for (const source of new Set(rows.map((row) => row.source))) {
    const sourceRows = rows.filter((row) => row.source === source);
    const weekRows = sourceRows.filter((row) => row.day >= weekStartDay);
    const previousRows = sourceRows.filter((row) => row.day < weekStartDay);
    const { title, label } = describeSource(source);
    const feature = { label, cost: sumBy(weekRows, (row) => row.cost), runs: sumBy(weekRows, (row) => row.turns), previousAvgCost: sumBy(previousRows, (row) => row.cost) / USAGE_PREVIOUS_WEEKS };
    featuresByBot.set(title, [...(featuresByBot.get(title) ?? []), feature]);
  }

  return [...featuresByBot.entries()]
    .map(([title, features]) => ({
      title,
      cost: sumBy(features, (feature) => feature.cost),
      previousAvgCost: sumBy(features, (feature) => feature.previousAvgCost),
      features: features.sort((a, b) => b.cost - a.cost),
    }))
    .sort((a, b) => b.cost - a.cost);
}

function formatCost(cost: number): string {
  if (cost > 0 && cost < 0.0005) return '<$0.001';
  return `$${cost.toFixed(3)}`;
}

function formatDelta(cost: number, previousAvgCost: number): string {
  if (previousAvgCost === 0) return '🆕';
  const pct = Math.round(((cost - previousAvgCost) / previousAvgCost) * 100);
  if (pct === 0) return '➖ 0%';
  return pct > 0 ? `🔺 +${pct}%` : `🔻 ${pct}%`;
}

function formatRuns(runs: number): string {
  return `${runs} ${runs === 1 ? 'run' : 'runs'}`;
}

function formatUsage({ cost, runs }: Pick<FeatureUsage, 'cost' | 'runs'>): string {
  return `${formatCost(cost)} · ${formatRuns(runs)} · $${(cost / runs).toFixed(4)} each`;
}

function formatBot({ title, cost, previousAvgCost, features }: BotUsage, totalCost: number): string[] {
  const share = totalCost > 0 ? Math.round((cost / totalCost) * 100) : 0;
  const header = `*${title}:* ${formatCost(cost)} (${share}%) ${formatDelta(cost, previousAvgCost)}`;
  const active = features.filter((feature) => feature.runs > 0);
  if (!active.length) return [header];
  if (active.length === 1 && features.length === 1) return [header, `  ${formatUsage(active[0])}`];

  // A single leftover is listed by name, since an "others" line would take the same space.
  const shown = active.length > MAX_FEATURES_PER_BOT + 1 ? active.slice(0, MAX_FEATURES_PER_BOT) : active;
  const others = active.slice(shown.length);
  return [
    header,
    ...shown.map((feature) => `  • ${feature.label}: ${formatUsage(feature)}`),
    ...(others.length ? [`  • ${others.length} others: ${formatCost(sumBy(others, (feature) => feature.cost))} · ${formatRuns(sumBy(others, (feature) => feature.runs))}`] : []),
  ];
}

function formatHighlights(bots: readonly BotUsage[], weekRows: readonly UsageAggregateRow[]): string[] {
  const lines: string[] = [];

  // Features with no earlier usage are skipped: they'd always win, and are marked as new above when their whole bot is.
  const increases = bots
    .flatMap((bot) => bot.features)
    .filter((feature) => feature.previousAvgCost > 0)
    .map(({ label, cost, previousAvgCost }) => ({ label, increase: cost - previousAvgCost }))
    .sort((a, b) => b.increase - a.increase);
  if (increases.length && increases[0].increase >= 0.001) {
    lines.push(`  • Biggest increase: ${increases[0].label}, +${formatCost(increases[0].increase)}`);
  }

  const costByDay = new Map<string, number>();
  weekRows.forEach((row) => costByDay.set(row.day, (costByDay.get(row.day) ?? 0) + row.cost));
  const [day, dayCost] = [...costByDay.entries()].sort((a, b) => b[1] - a[1])[0];
  lines.push(`  • Most expensive day: ${formatInTimeZone(`${day}T12:00:00Z`, 'UTC', 'EEEE')}, ${formatCost(dayCost)}`);

  const tokensIn = sumBy(weekRows, (row) => row.tokensIn);
  if (tokensIn > 0) {
    lines.push(`  • ${Math.round((sumBy(weekRows, (row) => row.tokensCached) / tokensIn) * 100)}% of input tokens were cached`);
  }
  return lines;
}

// rows: this week's usage plus that of the USAGE_PREVIOUS_WEEKS before it. Needs at least one row from this week.
export function buildUsageSummaryMessage(rows: readonly UsageAggregateRow[], weekStart: Date, to: Date): string {
  const weekStartDay = getDateString(weekStart);
  const weekRows = rows.filter((row) => row.day >= weekStartDay);
  const bots = groupByBot(rows, weekStartDay);
  const totalCost = sumBy(bots, (bot) => bot.cost);
  const previousAvgCost = sumBy(bots, (bot) => bot.previousAvgCost);
  const [fromLabel, toLabel] = [weekStart, to].map((date) => formatInTimeZone(date, DEFAULT_TIMEZONE, 'MMM d'));

  return [
    `💰 *AI weekly usage* (${fromLabel}–${toLabel})`,
    `*${formatCost(totalCost)}* · ${formatDelta(totalCost, previousAvgCost)} vs ${USAGE_PREVIOUS_WEEKS}-week avg · ${formatRuns(sumBy(weekRows, (row) => row.turns))} · ${formatNumber(sumBy(weekRows, (row) => row.tokensTotal))} tokens`,
    '',
    ...bots.flatMap((bot) => [...formatBot(bot, totalCost), '']),
    '📌 *Highlights*',
    ...formatHighlights(bots, weekRows),
  ].join('\n');
}
