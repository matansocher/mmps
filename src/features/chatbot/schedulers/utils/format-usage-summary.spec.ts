import type { UsageAggregateRow } from '@shared/ai';
import { buildUsageSummaryMessage } from './format-usage-summary';

const WEEK_START = new Date('2026-12-12T22:00:00Z'); // midnight of Dec 13 in Jerusalem
const TO = new Date('2026-12-19T20:30:00Z');
const PREVIOUS_DAY = '2026-12-12';

function row(source: string, cost: number, overrides: Partial<UsageAggregateRow> = {}): UsageAggregateRow {
  return { source, cost, chatId: null, day: '2026-12-14', turns: 1, tokensIn: 1000, tokensCached: 800, tokensTotal: 1200, ...overrides };
}

const build = (rows: UsageAggregateRow[]) => buildUsageSummaryMessage(rows, WEEK_START, TO);

describe('buildUsageSummaryMessage()', () => {
  it('should group features under their bot, with the cost per run and the change from the previous average', () => {
    const message = build([
      row('chatbot-chat', 0.08, { turns: 20 }),
      row('chatbot-chat', 0.02, { day: '2026-12-15', turns: 5 }),
      row('chatbot-whatsapp-idea-lookup', 0.01, { turns: 2 }),
      row('chatbot-whatsapp-idea-lookup', 0.015, { day: PREVIOUS_DAY }),
      row('chatbot', 0.15, { day: PREVIOUS_DAY }),
      row('rail', 0.01, { turns: 10 }),
      row('rail', 0.06, { day: PREVIOUS_DAY }),
      row('web-search', 0.02, { turns: 2 }),
    ]);

    expect(message).toEqual(
      [
        '💰 *AI weekly usage* (Dec 13–Dec 19)',
        '*$0.140* · 🔺 +87% vs 3-week avg · 39 runs · 6.0K tokens',
        '',
        '*🤖 Chatbot:* $0.110 (79%) 🔺 +100%',
        '  • Your chats: $0.100 · 25 runs · $0.0040 each',
        '  • WhatsApp idea lookup: $0.010 · 2 runs · $0.0050 each',
        '',
        '*✨ Web search:* $0.020 (14%) 🆕',
        '  $0.020 · 2 runs · $0.0100 each',
        '',
        '*🚆 Rail:* $0.010 (7%) 🔻 -50%',
        '  $0.010 · 10 runs · $0.0010 each',
        '',
        '📌 *Highlights*',
        '  • Biggest increase: WhatsApp idea lookup, +$0.005',
        '  • Most expensive day: Monday, $0.120',
        '  • 80% of input tokens were cached',
      ].join('\n'),
    );
  });

  it('should sum the cheapest features of a bot into one line', () => {
    const message = build(Array.from({ length: 7 }, (_, index) => row(`chatbot-feature-${index}`, 0.07 - index / 100)));
    expect(message).toContain('  • Feature 4: $0.030 · 1 run · $0.0300 each\n  • 2 others: $0.030 · 2 runs');
    expect(message).not.toContain('Feature 5');
  });

  it('should list a single leftover feature by name', () => {
    const message = build(Array.from({ length: 6 }, (_, index) => row(`chatbot-feature-${index}`, 0.01)));
    expect(message).toContain('Feature 5');
    expect(message).not.toContain('others');
  });

  it('should keep a bot that stopped being used, and show usage that has no feature tag', () => {
    const message = build([row('chatbot', 0.01), row('chatbot-chat', 0.02), row('wolt', 0.03, { day: PREVIOUS_DAY })]);
    expect(message).toContain('  • Untagged: $0.010 · 1 run');
    expect(message).toContain('*🍔 Wolt:* $0.000 (0%) 🔻 -100%');
    expect(message).not.toContain('Biggest increase');
  });

  it('should handle usage that cost nothing', () => {
    const message = build([row('chilli', 0, { tokensIn: 0, tokensCached: 0 })]);
    expect(message).toContain('*🐱 Chilli:* $0.000 (0%) 🆕');
    expect(message).not.toContain('NaN');
  });
});
