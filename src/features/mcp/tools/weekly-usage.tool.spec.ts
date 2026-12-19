import type { UsageAggregateRow } from '@shared/ai';
import { summarizeWeeklyUsage } from './weekly-usage.tool';

vi.mock('@shared/ai', () => ({ aggregateUsage: vi.fn() }));

// 28 days ending 2026-12-15: three previous weeks, then the current 7-day window (2026-12-09..15)
const DAY_KEYS = Array.from({ length: 28 }, (_, index) => new Date(Date.UTC(2026, 10, 18 + index)).toISOString().slice(0, 10));

function row(day: string, source: string, cost: number, turns = 1, tokensTotal = 100): UsageAggregateRow {
  return { day, source, chatId: null, cost, turns, tokensIn: 0, tokensCached: 0, tokensTotal };
}

describe('summarizeWeeklyUsage()', () => {
  it('should total the window, break it down by day and bot, and compare to the previous average', () => {
    const rows = [
      row('2026-12-15', 'chatbot', 1.5, 3, 1000),
      row('2026-12-09', 'chatbot', 0.5),
      row('2026-12-10', 'coach', 1, 2, 500),
      row('2026-11-20', 'chatbot', 3),
      row('2026-12-01', 'coach', 1.5),
    ];
    const summary = summarizeWeeklyUsage(rows, DAY_KEYS);

    expect(summary).toEqual({
      from: '2026-12-09',
      to: '2026-12-15',
      cost: 3,
      turns: 6,
      tokens: 1600,
      previousWeeklyAvgCost: 1.5,
      changePct: 100,
      daily: [
        { day: '2026-12-09', cost: 0.5 },
        { day: '2026-12-10', cost: 1 },
        { day: '2026-12-11', cost: 0 },
        { day: '2026-12-12', cost: 0 },
        { day: '2026-12-13', cost: 0 },
        { day: '2026-12-14', cost: 0 },
        { day: '2026-12-15', cost: 1.5 },
      ],
      bySource: [
        { source: 'chatbot', cost: 2, turns: 4 },
        { source: 'coach', cost: 1, turns: 2 },
      ],
    });
  });

  it('should leave changePct empty when there was no previous spend', () => {
    expect(summarizeWeeklyUsage([row('2026-12-15', 'chatbot', 1)], DAY_KEYS).changePct).toEqual(null);
  });
});
