import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { getDateString, getStartOfDay } from '@core/utils';
import { aggregateUsage } from '@shared/ai';
import type { UsageAggregateRow } from '@shared/ai';

const WEEK_DAYS = 7;
const PREVIOUS_WEEKS = 3;

const schema = z.object({});

export type DailyCost = { readonly day: string; readonly cost: number }; // day format: "YYYY-MM-DD"

export type SourceCost = { readonly source: string; readonly cost: number; readonly turns: number };

export type WeeklyUsage = {
  readonly from: string; // Format: "YYYY-MM-DD", first day of the 7-day window
  readonly to: string; // Format: "YYYY-MM-DD", today
  readonly cost: number; // USD
  readonly turns: number;
  readonly tokens: number;
  readonly previousWeeklyAvgCost: number; // USD, average of the 3 weeks before the window
  readonly changePct: number | null; // null when there is no previous spend to compare to
  readonly daily: DailyCost[]; // one entry per day of the window, oldest first, zero-filled
  readonly bySource: SourceCost[]; // most expensive first
};

function round(value: number, digits = 4): number {
  return Number(value.toFixed(digits));
}

// dayKeys: every day from the oldest previous week through today, oldest first
export function summarizeWeeklyUsage(rows: UsageAggregateRow[], dayKeys: string[]): WeeklyUsage {
  const weekDays = dayKeys.slice(-WEEK_DAYS);
  const weekStart = weekDays[0];
  const weekRows = rows.filter((row) => row.day >= weekStart);
  const previousCost = rows.filter((row) => row.day < weekStart).reduce((sum, row) => sum + row.cost, 0);

  const costByDay = new Map<string, number>();
  const bySource = new Map<string, { cost: number; turns: number }>();
  for (const row of weekRows) {
    costByDay.set(row.day, (costByDay.get(row.day) ?? 0) + row.cost);
    const entry = bySource.get(row.source) ?? { cost: 0, turns: 0 };
    bySource.set(row.source, { cost: entry.cost + row.cost, turns: entry.turns + row.turns });
  }

  const cost = weekRows.reduce((sum, row) => sum + row.cost, 0);
  const previousWeeklyAvgCost = previousCost / PREVIOUS_WEEKS;

  return {
    from: weekStart,
    to: weekDays[weekDays.length - 1],
    cost: round(cost),
    turns: weekRows.reduce((sum, row) => sum + row.turns, 0),
    tokens: weekRows.reduce((sum, row) => sum + row.tokensTotal, 0),
    previousWeeklyAvgCost: round(previousWeeklyAvgCost),
    changePct: previousWeeklyAvgCost > 0 ? round(((cost - previousWeeklyAvgCost) / previousWeeklyAvgCost) * 100, 1) : null,
    daily: weekDays.map((day) => ({ day, cost: round(costByDay.get(day) ?? 0) })),
    bySource: [...bySource.entries()].map(([source, entry]) => ({ source, cost: round(entry.cost), turns: entry.turns })).sort((a, b) => b.cost - a.cost),
  };
}

async function runner(): Promise<WeeklyUsage> {
  const now = new Date();
  const totalDays = WEEK_DAYS * (PREVIOUS_WEEKS + 1);
  const dayKeys = Array.from({ length: totalDays }, (_, index) => getDateString(getStartOfDay(now, index - totalDays + 1)));
  const rows = await aggregateUsage({ from: getStartOfDay(now, 1 - totalDays), to: now });
  return summarizeWeeklyUsage(rows, dayKeys);
}

export const weeklyUsageTool = tool(runner, {
  name: 'weekly_ai_usage',
  description: `AI usage and cost (USD) across all bots for the last ${WEEK_DAYS} days including today, compared to the average of the ${PREVIOUS_WEEKS} weeks before. Returns JSON: from, to, cost, turns, tokens, previousWeeklyAvgCost, changePct (null when there is nothing to compare), daily (cost per day, oldest first) and bySource (cost and turns per feature, named after its bot, most expensive first). Read-only, suited to widgets.`,
  schema,
});
