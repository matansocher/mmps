# Chatbot

**AI-Powered Conversational Assistant** - The flagship bot with advanced features and 35+ integrated tools.

## Overview

The Chatbot is MMPS's most advanced bot, powered by OpenAI models via LangChain/LangGraph. It provides intelligent conversation with access to external tools like weather, reminders, calendar integration, GitHub, and more.

::: tip Deep dive
For a full walkthrough of the AI internals — the LangGraph ReAct agent, MongoDB checkpointer, summarization, and token/cost observability — see the [Chatbot Deep Dive](/bots/chatbot-deep-dive).
:::

## Features

### Core Features
- **Conversational AI** - Natural language understanding and generation
- **Tool Integration** - 41 tools for extending capabilities
- **Memory** - Durable conversation history persisted to MongoDB (LangGraph checkpointer), with automatic summarization to keep context bounded, plus long-term facts you can view and edit with `/memory`
- **Guardrails** - Redacts secrets, treats third-party content as untrusted, asks for confirmation before acting on it, and won't open web addresses the model made up
- **Observability** - Cross-bot token usage and cost are metered, logged, and persisted (90-day TTL), with a weekly summary
- **Error Handling** - Graceful degradation and fallbacks

### Replies & Buttons
- **Live replies** - The reply shows up as a draft while the model writes it, then the full message replaces it. The checklist is hidden once the draft appears
- **Progress checklist** - While tools run, one message lists each step with its result (counts and weather only, never third-party text). It is removed before the reply
- **Next steps** - Up to 3 suggested buttons under a reply. Tapping one sends its label as your next message
- **Receipts** - Creating a reminder or a calendar event sends a receipt with **undo / 1 hour later / edit** buttons (all-day events have no "1 hour later")
- **Retry** - When a turn fails or a tool was unavailable, buttons offer to try again now or in 10 minutes. They are left out if something may already have been changed, or if the message had an image
- **Reactions** - React to one of the bot's replies: 🤯 explains it more simply, 👎 tries a different approach, ✍ saves its lasting facts to memory, 😴 brings it back as a reminder tomorrow morning
- **Small touches** - The bot reacts to your messages with a fitting emoji, answers a plain "thanks" with ❤ only, and sends confetti for birthdays and a new workout streak record

Buttons, receipts and most scheduled messages are in Hebrew.

### Available Tools
- 🌤️ **Weather** - Current conditions and forecasts
- ⏰ **Reminders** - Set and manage reminders
- 📅 **Calendar** - Create, list, update and delete Google Calendar events, and invite guests by email or saved contact name (Google sends them the invite, update and cancellation emails). Contacts are added, listed and removed in chat
- 🐙 **GitHub** - Repository and code interaction
- 🔍 **Web Search** - Search the internet
- 🌐 **Browse URL** - Open a link and read its main text (no JavaScript or clicking)
- 🎮 **Game Scores** - Metacritic score, user score and details for a game, with fuzzy name matching and suggestions (IGDB fallback)
- 🎬 **Video Summary** - Summarize a YouTube or TikTok video in the background; the summary arrives as its own message
- ⚽ **Football Follows** - Choose which leagues and teams appear in the daily football updates, and hide results to avoid spoilers
- 📰 **Transfer News** - Live football transfer rumours and deals by player, club or deal stage
- 🏀 **NBA** - Results, live scores and fixtures, conference standings and the playoff bracket. Standings and the bracket are sent as an image
- 🍽️ **Restaurant Booking** - A Tabit or Ontopo link with the date, time and party size filled in. For Tabit it also shows free times and whether a credit card is needed. It never books by itself, and it remembers which restaurant a name means
- And 29 more tools (see [AI Tools](/development/ai-tools#available-tools))

## Configuration

### Environment Variables

```bash
# Required
CHATBOT_TELEGRAM_BOT_TOKEN=your-token

# AI Model
OPENAI_API_KEY=sk-...           # For ChatGPT

# Your Gmail address: the default calendar, and "send to me" in the gmail tool
MY_EMAIL=you@gmail.com          # The server does not start without it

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
  allowedUpdates: [...API_CONSTANTS.DEFAULT_UPDATE_TYPES, 'message_reaction'], // reactions are off by default
  commands: {
    START: { command: '/start', description: 'התחלה מחדש', hide: true },
    MEMORY: { command: '/memory', description: 'צפייה ועריכה של מה שאני זוכר עליך' },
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

- **Daily Summary** - At 23:00. Opens with "The Daily You", a short AI-written satirical front page about the day (dropped if it fails), then tomorrow's weather, calendar, birthdays and unfinished reminders
- **Football Updates** - Sends a match-card image with a short caption at 12:59 and 23:59, for the leagues and teams picked with the `football_follows` tool (all by default). With results hidden, the image and caption are covered until tapped
- **Weekly Usage Summary** - Saturdays at 22:30, DMs the owner a chart of weekly spend over the last 12 weeks and the past week's AI cost per bot and feature, compared with the average of the 3 weeks before
- **Email Cleanup** - 12:00 and 20:00. Classifies up to 50 unread inbox emails from the last 3 days that weren't checked before (oldest first, batches of 20, sender, subject and snippet only, `store: false`). Emails classified as `spam` or `advertisement` with confidence above 0.75 are listed in a message with **delete / keep** buttons, up to 20 per message. Nothing moves to Gmail Trash until the owner taps delete. If every classification batch fails, the owner gets a warning.
- **Email Digest** - Right after each cleanup. Reads up to 30 emails from the last 3 days that weren't scanned before, read or unread, skipping the promotions and social categories, suspected spam, and login codes or password resets. Each item can suggest a calendar event, a reminder, or a reply that is still owed, with one-tap buttons (**add event / remind / reply later / open email**). Up to 6 items per message. Nothing is sent when no email has a suggestion.
- **Birthday Reminder** - 18:00, from all-day Google Calendar events whose title contains "birthday"
- **Reminders** - Sent at their due time through the [job queue](/architecture/patterns#background-jobs-queue), with a check every 15 minutes as a safety net. Buttons snooze them for 15 minutes, 1 hour, 3 hours or until tomorrow at 09:00
- **Transfer News** - 21:00, a table per deal stage of the notable football transfers, collected hourly at :15. A move counts when a top-5 league club is on either side, the player is well known or worth at least €20M, and a rumour has at least a 30% chance (10% above €30M). Each stage of a deal appears in 2 digests

The full list is in `chatbot-scheduler.service.ts`; see also the [deep dive](/bots/chatbot-deep-dive#_15-proactive-schedulers-cron).

### WhatsApp (personal number)

Off by default. With `WHATSAPP_DIGEST_ENABLED=true` the chatbot links to the owner's personal WhatsApp as a linked device (independent of the [Stickers](/bots/stickers) webhook) and adds:

- **Digest** - at 00:00, 09:00, 12:00, 15:00, 18:00 and 21:00, a paged summary of the chats since the last digest, with voice notes transcribed. A chat with suggestions on can carry a reason to write back, new lasting facts about the person (saved to `WhatsAppPersonFacts`) and something to ask about later (a follow-up). The digest may also add one idea the owner didn't think of; disliked ideas are remembered. Write-back suggestions also skip unsaved contacts, such as businesses, one-time codes and strangers.
- **Suggestions, not drafts** - off for every chat until the owner asks the chatbot to turn them on for that person or group, one chat at a time (`suggestMessages` on the contact). Suggestions name whom to write to: a **💬 Open chat** button opens the WhatsApp chat, time buttons set a reminder to write later (in 1 hour, 2 hours before the event, this morning, this evening, tomorrow), and **🔕 Don't suggest** turns suggestions off for that chat again. With several recipients the owner picks one first.
  - **08:00** - for today's calendar events with other participants, suggests reminding them (the smallest matching WhatsApp group when there is one), with saved facts about them.
  - **20:00** - follow-ups that are due ("ask Dana how the interview went"), skipped when today's chat shows it was already discussed.
  - **Due reminders** - a reminder that is done by writing to someone gets an Open chat button.
- **Voice-note transcription** - off until the owner turns it on for a chat. Voice notes up to 15 minutes long are answered with their transcript, as a reply to the note. The first transcript in a chat explains how to stop it: anyone there can send `הפסק תמלול` to stop and `הפעל תמלול` to resume. Others can only resume where it was stopped from the chat; the owner can also turn it on this way in any chat. The owner is told when someone else changes it.
- **Nicknames** - the owner can save what they call a person or group ("Moshe is saved as Mush", or "Ran and Idan" for a group), so later messages go to the right chat. They are stored on the contact in `WhatsAppContacts`.
- **`whatsapp` tool** - find contacts, groups and recent chats, save, list or remove nicknames, list the chats with suggestions or transcription on, search today's messages, list or delete saved facts, turn voice-note transcription or suggestions on or off for one chat, and prepare a message. A prepared message is never sent by the agent: it arrives as a separate message with the exact text and **Send / Cancel** buttons, and only the owner's tap sends it.

Message text is erased every night soon after midnight, so search only covers today. Collections (db `Chatbot`): `WhatsAppTranscript`, `WhatsAppDailyDigest`, `WhatsAppDigestViews`, `WhatsAppDislikedIdeas`, `WhatsAppContacts`, `WhatsAppDrafts`, `WhatsAppPersonFacts`, `WhatsAppNudges`, `WhatsAppFollowUps`.

```bash
WHATSAPP_DIGEST_ENABLED=true
WHATSAPP_SESSION_ENCRYPTION_KEY=...   # openssl rand -base64 32; changing it makes the saved session unreadable
```

### Telegram Business (secretary)

When the owner connects the bot to their Telegram account as a business bot, it also handles their private chats:

- **Voice notes** are transcribed into the chat. In the `WIFE_USER_ID` chat, either side can stop or resume this with the same phrases as on WhatsApp.
- **Daily digest** - at 23:30, a summary per chat with one-tap buttons for suggested calendar events and reminders. An open request from the other person with no date gets a reminder for 09:00 the next day. The stored messages are then deleted.
- **Check-in** - Monday to Wednesday at 11:13, offers to send a fixed message to the `WIFE_USER_ID` chat if there was no conversation that day. It is sent only on a tap, and needs `OWNER_BUSINESS_CONNECTION_ID`.

Collections (db `Chatbot`): `Messages`, `Actions`, `ChatSettings`.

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

Token/cost metering is **cross-bot**. The shared module lives in `shared/ai/usage/` and is used by every live AI call site in the repo. For LangChain calls, a `UsageCallbackHandler` (`shared/ai/utils/usage-callback-handler.ts`) is attached to each `invoke` as a runtime callback; it sums token usage across the whole call (ReAct loop, structured output, or summarization) and counts LLM/tool calls. `recordModelUsage({ source, chatId?, handler, durationMs })` then logs a `💰 usage` line and persists an aggregated record tagged with the originating bot.

The `@services/openai` helpers (`getResponse`, web search, image generation, transcription) take a `source` and record their own usage through `recordUsage`, including web search fees and per-minute audio prices. Embeddings are the only calls that are **not** metered.

Each source names a bot and a feature, such as `chatbot-chat`, `chatbot-email-digest` or `learner-tutor`, so the weekly report can break cost down by feature. Sources without a bot prefix, like `web-search`, get their own line.

- **Cost** is computed from the prices in the `model-prices` collection, loaded into memory at boot. Models missing there are seeded from `DEFAULT_PRICES` in `shared/ai/utils/model-pricing.ts`, which is also the fallback when Mongo can't be read. Rates are USD per 1M tokens, with separate rates for cached input and cache writes; both are subsets of the input count. `resolveModelPrice` resolves dated snapshots (e.g. `gpt-4.1-mini-2025-04-14`) to their base model, but **not** sibling models — `gpt-5-mini` has its own entry rather than inheriting `gpt-5` pricing. Unknown models report cost `0` and log a warning.
- **Monthly price update** — a scheduler (`schedulers/model-pricing-check.ts`, 1st of the month at 10:00) compares the stored prices of the chat, transcription and image models and web search with OpenAI's published ones. Normal changes are saved and used right away, and the owner is told. A change of more than 3x, or to zero, waits for **Approve / Ignore** buttons. The owner is also told when a price disappears from the page or the check fails; silence means nothing changed.
- **Storage** — one record per call in db `Chatbot`, collection `usage` (`shared/ai/usage/`), with a **90-day TTL**. Fields: `source`, `chatId`, `model`, `tokensIn`, `tokensOut`, `tokensTotal`, `tokensCached`, `cost`, `durationMs`, `llmCalls`, `toolCalls`, `createdAt`. Writes are fire-and-forget so metering never blocks a reply.
- **Aggregation** — `aggregateUsage({ source?, chatId?, from?, to? })` rolls usage up per source + user per day (`Asia/Jerusalem`).
- **Weekly report** — a scheduler (`schedulers/usage-summary.ts`, Saturdays 22:30) DMs the owner a 12-week spend chart, then the last 7 days per bot and feature against the average of the 3 weeks before, with highlights (biggest increase, most expensive day, share of cached input).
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
- `model-prices` - OpenAI prices used to compute cost
- `SavedRestaurant` - Which restaurant a name means, for booking links
- `PendingRumour`, `SentRumour`, `Cursor` - State of the transfer news digest (3-day and 120-day TTL; `Cursor` has none)
- `Memories` - Long-term facts about the user (no TTL)
- `CalendarContacts` - Names and emails for calendar invites
- `BotReplies` - Reply texts, so a reaction can refer to them (30-day TTL)
- `SavedPrompts` - Prompts behind next-step and retry buttons (7-day TTL)
- `EmailSpamChecks`, `EmailCleanupProposals`, `EmailDigests`, `EmailEvents` - State of the email cleanup and digest

Background jobs are stored in the `Jobs` database (see [Background Jobs](/architecture/patterns#background-jobs-queue)).

Shared domains used by the tools (reminders, trainer, cooker, friends, followers, watchers) also live in the `Chatbot` database; the tools additionally read the `Coach`, `Wolt` and `Worldly` databases.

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
