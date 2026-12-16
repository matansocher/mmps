# Chatbot

**AI-Powered Conversational Assistant** - The flagship bot with advanced features and 30+ integrated tools.

## Overview

The Chatbot is MMPS's most advanced bot, powered by OpenAI models via LangChain/LangGraph. It provides intelligent conversation with access to external tools like weather, reminders, calendar integration, GitHub, and more.

::: tip Deep dive
For a full walkthrough of the AI internals — the LangGraph ReAct agent, MongoDB checkpointer, summarization, and token/cost observability — see the [Chatbot Deep Dive](/bots/chatbot-deep-dive).
:::

## Features

### Core Features
- **Conversational AI** - Natural language understanding and generation
- **Tool Integration** - 35 tools for extending capabilities
- **Memory** - Durable conversation history persisted to MongoDB (LangGraph checkpointer), with automatic summarization to keep context bounded, plus long-term facts you can view and edit with `/memory`
- **Guardrails** - Redacts secrets, treats third-party content as untrusted, asks for confirmation before acting on it, and won't open web addresses the model made up
- **Observability** - Cross-bot token usage and cost are metered, logged, and persisted (90-day TTL), with a weekly summary
- **Error Handling** - Graceful degradation and fallbacks

### Available Tools
- 🌤️ **Weather** - Current conditions and forecasts
- ⏰ **Reminders** - Set and manage reminders
- 📅 **Calendar** - Create, list, update and delete Google Calendar events, and invite guests by email (Google sends them the invite, update and cancellation emails)
- 🐙 **GitHub** - Repository and code interaction
- 🔍 **Web Search** - Search the internet
- 🌐 **Browse URL** - Open a link and read its main text (no JavaScript or clicking)
- 🎮 **Game Scores** - Metacritic score, user score and details for a game, with fuzzy name matching and suggestions (IGDB fallback)
- And 28 more tools (see [AI Tools](/development/ai-tools#available-tools))

## Configuration

### Environment Variables

```bash
# Required
CHATBOT_TELEGRAM_BOT_TOKEN=your-token

# AI Model
OPENAI_API_KEY=sk-...           # For ChatGPT

# Optional Tools
GITHUB_APP_ID=123456                 # For GitHub App authentication
GITHUB_APP_PRIVATE_KEY=-----BEGIN RSA PRIVATE KEY-----...  # GitHub App private key
GITHUB_APP_INSTALLATION_ID=456789    # GitHub App installation ID for the repo
WEATHERAPI_KEY=...              # For weather data
GOOGLE_CALENDAR_REFRESH_TOKEN=... # OAuth refresh token (calendar scope, minted with GMAIL_CLIENT_ID/SECRET), needed to invite attendees; without it the calendar falls back to the GOOGLE_CALENDAR_CLIENT_EMAIL/PRIVATE_KEY service account, which can't invite
```

### Bot Config

```typescript
export const BOT_CONFIG = {
  id: 'CHATBOT',
  name: 'Chatbot 🤖',
  token: 'CHATBOT_TELEGRAM_BOT_TOKEN',
  commands: {
    START: { command: '/start', description: 'Start over', hide: true },
    MEMORY: { command: '/memory', description: 'See and edit what I remember about you' },
  },
};
```

## Getting Started

### 1. Create a Bot Token

1. Open Telegram and search for [@BotFather](https://t.me/botfather)
2. Send `/newbot` and follow prompts
3. Copy the token to your `.env` file

### 2. Set Up AI Model

**OpenAI:**
- Visit [platform.openai.com](https://platform.openai.com)
- Create an API key
- Add to `.env`: `OPENAI_API_KEY=sk-...`

### 3. Set Up GitHub Integration (Optional)

To enable GitHub repository interactions:

1. **Create a GitHub App** at [github.com/settings/apps](https://github.com/settings/apps)
2. **Configure permissions**:
   - Issues: Read & Write
   - Pull requests: Read & Write
3. **Install the app** on your target repository
4. **Get credentials**:
   - App ID: Found in app settings
   - Private Key: Generate in app settings
   - Installation ID: 
     - For personal account: Go to [github.com/settings/installations](https://github.com/settings/installations)
     - For organization: Go to [github.com/organizations/{owner}/settings/installations](https://github.com/organizations)
     - Click your app installation → Check the URL for the installation ID
5. **Add to `.env`**:
   ```bash
   GITHUB_APP_ID=your-app-id
   GITHUB_APP_PRIVATE_KEY=-----BEGIN RSA PRIVATE KEY-----\n...\n-----END RSA PRIVATE KEY-----
   GITHUB_APP_INSTALLATION_ID=your-installation-id
   ```

### 4. Run the Bot

```bash
LOCAL_ACTIVE_BOT_ID=CHATBOT npm run dev
```

### 5. Start Chatting

Open Telegram and search for your bot. Send `/start` to begin!

## Commands

| Command | Description |
|---------|-------------|
| `/start` | Start the bot |
| `/memory` | See, edit and delete what the bot remembers about you |

## Architecture

### Service Layer

```
ChatbotController (grammY handlers)
  ↓
ChatbotService (business logic)
  ↓
AiService (LangGraph agent)
  ↓
Tools (weather, reminders, etc.)
```

### Scheduled Tasks

- **Daily Summary** - Generates daily summary at 23:00
- **Football Updates** - Sends a match-card image with a short caption at 12:59 and 23:59
- **Flight Traffic Alerts** - Hourly at :05, counts airborne aircraft over Israel and Iran (ADS-B via adsb.lol with an adsb.fi fallback, filtered to the Worldly border polygon), and DMs the owner once when traffic drops to 25% or less of the same-hour median of the last 14 days. It sends a second message when traffic is back to at least 50%. Nothing fires during the first 7 days of history or in hours whose typical count is below 8 (`schedulers/flight-traffic-check.ts`, `shared/flight-traffic/`)
- **Weekly Usage Summary** - Saturdays at 22:30, DMs the owner the past week's cross-bot LLM cost/usage breakdown (per bot + per user, from `aggregateUsage`)
- **Email Cleanup** - 12:00 and 20:00 (Asia/Jerusalem). Checks up to 50 unread inbox emails from the last 24h using OpenAI `gpt-6-luna` structured responses, in batches of 20. Sends only Gmail ID, sender, subject, and snippet, treating email fields as untrusted data rather than instructions; response storage is disabled (`store: false`). Moves only `spam` or `advertisement` results with confidence > 0.75 to Gmail Trash; `keep` results stay untouched at any confidence. Confidence is model-assessed, not a calibrated probability. Before any trash action, validates the entire batch schema and requires every input ID exactly once (no missing, duplicate, or unknown IDs). Failed batches remain untouched and later batches still run; Gmail trash calls are limited to 5 at a time. Silent unless something was successfully trashed (then a report with confidence scores), or every classification batch failed (then a warning DM). Uses the existing `OPENAI_API_KEY`; no new credentials.

### WhatsApp (personal number)

Off by default. With `WHATSAPP_DIGEST_ENABLED=true` the chatbot links to the owner's personal WhatsApp as a linked device (independent of the [Stickers](/bots/stickers) webhook) and adds:

- **Digest** - at 00:00, 09:00, 12:00, 15:00, 18:00 and 21:00, a paged summary of the chats since the last digest, with voice notes transcribed. A chat with suggestions on can carry a reason to write back, new lasting facts about the person (saved to `WhatsAppPersonFacts`) and something to ask about later (a follow-up). The digest may also add one idea the owner didn't think of; disliked ideas are remembered. Write-back suggestions also skip unsaved contacts, such as businesses, one-time codes and strangers.
- **Suggestions, not drafts** - off for every chat until the owner asks the chatbot to turn them on for that person or group, one chat at a time (`suggestMessages` on the contact). Suggestions name whom to write to: a **💬 Open chat** button opens the WhatsApp chat, time buttons set a reminder to write later (in 1 hour, 2 hours before the event, this morning, this evening, tomorrow), and **🔕 Don't suggest** turns suggestions off for that chat again. With several recipients the owner picks one first.
  - **08:00** - for today's calendar events with other participants, suggests reminding them (the smallest matching WhatsApp group when there is one), with saved facts about them.
  - **20:00** - follow-ups that are due ("ask Dana how the interview went"), skipped when today's chat shows it was already discussed.
  - **Due reminders** - a reminder that is done by writing to someone gets an Open chat button.
- **`whatsapp` tool** - find contacts and recent chats, search today's messages, list or delete saved facts, turn voice-note transcription or suggestions on or off for one chat, and prepare a message. A prepared message is never sent by the agent: it arrives as a separate message with the exact text and **Send / Cancel** buttons, and only the owner's tap sends it.

Message text is erased every night soon after midnight, so search only covers today. Collections (db `Chatbot`): `WhatsAppTranscript`, `WhatsAppDailyDigest`, `WhatsAppDigestViews`, `WhatsAppDislikedIdeas`, `WhatsAppContacts`, `WhatsAppDrafts`, `WhatsAppPersonFacts`, `WhatsAppNudges`, `WhatsAppFollowUps`.

```bash
WHATSAPP_DIGEST_ENABLED=true
WHATSAPP_SESSION_ENCRYPTION_KEY=...   # openssl rand -base64 32; changing it makes the saved session unreadable
```

### Memory & Context

Memory has three layers:

- **Persistence (checkpointer)** — `agent/checkpointer.ts` provides a MongoDB-backed LangGraph checkpointer (`@langchain/langgraph-checkpoint-mongodb`, db `Chatbot`, 30-day TTL, older snapshots pruned so each thread keeps only its 2 newest checkpoints), injected into `ChatbotService` via `chatbot.init.ts`. Each user's history is keyed by `thread_id` (derived from `chatId`) and **survives restarts and deploys** — replacing the in-memory `MemorySaver`.
- **Summarization** — `chatbot.service.ts` registers LangChain's `summarizationMiddleware`. When a thread grows past the trigger (~24k tokens, or ~40 messages holding at least ~16k tokens), the older turns are compressed into a running summary and the most recent ~8k tokens are kept verbatim. The summary is persisted by the checkpointer, so old context is **compressed in Mongo rather than dropped**. Summaries run on a separate `gpt-6-luna` instance without a custom temperature.
- **Long-term memory** — durable facts about the user in `Chatbot.Memories`, saved by the `memory` tool and added to the system prompt on every model call. See the [deep dive](/bots/chatbot-deep-dive#long-term-memory).

Tune via environment variables:

```bash
# Optional: conversation summarization (defaults in code)
CHATBOT_SUMMARY_TRIGGER_TOKENS=24000  # summarize once retained history passes this many tokens (primary bound)
CHATBOT_SUMMARY_TRIGGER_MESSAGES=40   # also summarize once a thread passes this many messages (OR; needs 2x KEEP_TOKENS)
CHATBOT_SUMMARY_KEEP_TOKENS=8000      # recent tokens kept verbatim after summarizing

# Optional: long-term memory added to the system prompt
CHATBOT_MEMORY_MAX_FACTS=100
CHATBOT_MEMORY_MAX_CHARS=8000
```

### Token & Cost Observability

Token/cost metering is **cross-bot**. The shared module lives in `shared/ai/usage/` and is used by every live AI call site in the repo. A `UsageCallbackHandler` (`shared/ai/utils/usage-callback-handler.ts`) is attached to each `invoke` as a runtime callback; it sums token usage across the whole call (ReAct loop, structured output, or summarization) and counts LLM/tool calls. `recordModelUsage({ source, chatId?, handler, durationMs })` then logs a `💰 usage` line and persists an aggregated record tagged with the originating bot.

Instrumented sources: `chatbot`, `chatbot-secretary`, `chilli`, `rail`, `learner-practice` and `learner-tutor`. Raw `@services/openai` helpers (embeddings, image, audio, plain completions) are **not** metered — they bill in different units.

- **Cost** is computed from a price map in `shared/ai/utils/model-pricing.ts` (USD per 1M tokens, with a separate cheaper `cachedInput` rate). Cached input tokens are a subset of the input count and are billed at the cache-hit rate. `resolveModelPrice` resolves dated snapshots (e.g. `gpt-4.1-mini-2025-04-14`) to their base model, but **not** sibling models — `gpt-5-mini` has its own entry rather than inheriting `gpt-5` pricing. Unknown models report cost `0` and log a warning.
- **Pricing drift check** — a monthly scheduler (`schedulers/model-pricing-check.ts`, 1st of the month at 10:00) diffs `MODEL_PRICING` against OpenAI's published prices and DMs the owner **only when something drifted**, so silence means the table is still accurate.
- **Storage** — one record per call in db `Chatbot`, collection `usage` (`shared/ai/usage/`), with a **90-day TTL**. Fields: `source`, `chatId`, `model`, `tokensIn`, `tokensOut`, `tokensTotal`, `tokensCached`, `cost`, `durationMs`, `llmCalls`, `toolCalls`, `createdAt`. Writes are fire-and-forget so metering never blocks a reply.
- **Aggregation** — `aggregateUsage({ source?, chatId?, from?, to? })` rolls usage up per source + user per day (`Asia/Jerusalem`).
- **Weekly report** — a scheduler (`schedulers/usage-summary.ts`, Saturdays 22:30) calls `aggregateUsage` for the last 7 days and DMs the owner a cost/usage breakdown, including a per-bot ("By bot") split.
- **Kill-switch** — set `CHATBOT_USAGE_TRACKING=false` to disable entirely.

```bash
# Optional: per-turn token/cost observability (defaults on)
CHATBOT_USAGE_TRACKING=false   # disable token/cost metering
```

## Database

**Database name**: `Chatbot` for LangGraph checkpoints and usage records; chatbot tools also use shared feature databases.

Collections:
- LangGraph checkpoint collections (`checkpoints`, `checkpoint_writes`) - Durable conversation memory with 30-day TTL; pruned to the 2 newest checkpoints per thread (backfill: `npx tsx src/features/chatbot/scripts/prune-checkpoints.ts [--apply]`)
- `usage` - Per-turn token/cost records with 90-day TTL
- `Memories` - Long-term facts about the user (no TTL)

Shared domains used by the tools (reminders, calendar events, trainer, cooker, friends, followers, watchers) also live in the `Chatbot` database; the tools additionally read the `Coach`, `Wolt` and `Worldly` databases.

## Tool Development

To add a new tool to the chatbot:

1. Create a tool file in `src/shared/ai/tools/{name}/{name}.tool.ts`
2. Define schema with Zod:

```typescript
import { tool } from '@langchain/core/tools';
import { z } from 'zod';

const schema = z.object({
  param: z.string().describe('Parameter description'),
});

async function runner(input: z.infer<typeof schema>) {
  // Implementation
}

export const myTool = tool(runner, {
  name: 'my-tool',
  description: 'Tool description',
  schema,
});
```

3. Export it from `src/shared/ai/tools/index.ts` and register it in `src/features/chatbot/agent/agent.ts`. List its read-only actions in `READ_ONLY_TOOL_ACTIONS`, and add it to `UNTRUSTED_TOOL_ACTIONS` if it returns third-party text
4. Test thoroughly

## Troubleshooting

### Bot Not Responding

Check:
- Bot token is correct in `.env`
- OPENAI_API_KEY is set
- MongoDB is running
- No errors in console logs

### API Rate Limiting

If you get rate limit errors:
- Reduce request frequency
- Upgrade API plan if available
- Implement exponential backoff

### Memory Issues

If the bot uses too much memory:
- Lower `CHATBOT_SUMMARY_TRIGGER_TOKENS` / `CHATBOT_SUMMARY_KEEP_TOKENS` so threads are summarized sooner and kept shorter
- Old conversations expire automatically via the checkpointer's 30-day TTL
- Monitor with `npm run dev:debug`

## Performance Tips

1. **Use faster models** - Keep reasoning effort at `none` for the fastest responses
2. **Cache tool results** - Don't call same tool twice
3. **Bound context** - Summarization keeps thread size in check; tune the trigger/keep thresholds
4. **Monitor logs** - Use [Grafana Cloud logging](/deployment/monitoring) in production

## Next Steps

- [Architecture Overview](/architecture/overview)
- [Tool Development](/development/ai-tools)
- [Testing Guide](/development/testing)
- [All Bots](/bots/overview)
