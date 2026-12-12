import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { MY_USER_ID } from '@core/config';
import { getErrorMessage } from '@core/utils';
import { handleEvent, handleListSubscriptions, handleSearch, handleSubscribe, handleTrending, handleUnsubscribe } from './utils';

const chatId = MY_USER_ID;

const schema = z.object({
  action: z.enum(['subscribe', 'unsubscribe', 'list', 'trending', 'search', 'event']).describe('The action to perform'),
  marketIdentifier: z.string().optional().describe('Polymarket URL or market slug - required for subscribe and unsubscribe'),
  keyword: z.string().optional().describe('Search keyword/tag - required for search action (e.g., "bitcoin", "trump", "fed", "sports")'),
  slug: z.string().optional().describe('Event slug - required for event action (e.g., "israel-strikes-iran-by-february-28-2026")'),
});

async function runner({ action, marketIdentifier, keyword, slug }: z.infer<typeof schema>): Promise<string> {
  try {
    switch (action) {
      case 'subscribe':
        return handleSubscribe(chatId, marketIdentifier);

      case 'unsubscribe':
        return handleUnsubscribe(chatId, marketIdentifier);

      case 'list':
        return handleListSubscriptions(chatId);

      case 'trending':
        return handleTrending();

      case 'search':
        return handleSearch(keyword);

      case 'event':
        return handleEvent(slug);

      default:
        return JSON.stringify({ success: false, error: `Unknown action: ${action}` });
    }
  } catch (err) {
    return JSON.stringify({ success: false, error: `Failed to ${action}: ${getErrorMessage(err)}` });
  }
}

export const polymarketTool = tool(runner, {
  name: 'polymarket',
  description: `Manage Polymarket prediction market subscriptions, search for markets, and view trending markets.

Actions:
- subscribe: Subscribe to a Polymarket prediction market or multi-outcome event using URL or slug. Works for both binary Yes/No markets and multi-outcome events like "World Cup Winner" (where each team/candidate has its own probability). You'll receive daily updates at 16:00 with current prices and 24h changes.
- unsubscribe: Unsubscribe from a market or event using URL, slug, or name.
- list: List all active Polymarket subscriptions.
- trending: Show top 10 trending markets by 24-hour trading volume.
- search: Search for markets by keyword/topic. Returns events sorted by 24h volume. Common keywords: "bitcoin", "trump", "fed", "sports", "crypto", "elections".
- event: Get a specific event by its slug. For multi-outcome events (e.g. "world-cup-winner") returns each outcome with its probability; for regular events returns the underlying markets.

When users mention following/tracking prediction markets, betting odds, election/tournament winners, or want market updates, use this tool.

Replying:
- Subscribe accepts full URLs or slugs. After subscribing, confirm the market question and current Yes price.
- Format subscription lists with questions, slugs, and dates; search results with rank, title, and 24h volume.
- An odds bars image is sent automatically for event, trending, and subscribe results, so keep their text compact: highlight the top few outcomes/markets with their odds instead of repeating the full list.
- Use emojis (📊, 📈, 📉, 🟢, 🔒, 🔍).

Examples:
- "Subscribe to the Fed rate decision market" -> subscribe with marketIdentifier
- "Track polymarket.com/event/fed-decision-in-january" -> subscribe with URL
- "Follow the World Cup winner odds" / "Track polymarket.com/event/world-cup-winner" -> subscribe with URL (multi-outcome)
- "Unsubscribe from Fed market" -> unsubscribe with market name
- "Show my Polymarket subscriptions" -> list
- "What's trending on Polymarket?" -> trending
- "Search for bitcoin markets" -> search with keyword "bitcoin"
- "Find Trump-related predictions" -> search with keyword "trump"
- "Who's favorite to win the World Cup?" -> event with slug "world-cup-winner"
- "What markets are under israel-strikes-iran-by-february-28-2026?" -> event with slug`,
  schema,
});
