# Rail

**Israel Rail Trip Planner** - A public Hebrew/English bot for Israel Railways and the Tel Aviv light rail Red Line.

## Overview

Rail bot answers train questions in Hebrew or English, by text, voice note or shared location. Ask where from, where to and (optionally) when, and it replies with the next trains, platforms, transfers, delays, crowding and the last train home. It is a LangGraph agent limited to rail topics; anything else gets a polite refusal.

## Features

- 🚆 **Israel Railways** - Next trains between stations, by departure or arrival time ("be in Jerusalem by 9 tomorrow")
- 🚊 **Light Rail** - Tel Aviv Red Line departures and nearest stations, including a station map image
- 🔀 **Combined Trips** - One plan that joins the Red Line, the walk at the interchange and the train, in either direction
- 📍 **Places & Locations** - An address, landmark or shared location is mapped to the nearest station, with the walk to or from it
- 🎙️ **Voice Notes** - Transcribed, up to 60 seconds
- 🔘 **Result Buttons** - Later trains, the way back, refresh, and a live map of where your train is
- 🌐 **Bilingual** - Replies in the language of your latest message; `/actions` switches the default language and sets the command menu
- ✉️ **Contact** - `/actions` lets users message or chat with the developer
- 👋 **Onboarding** - A three-step intro (language, what it can do, a sample search) on the first `/start`

### Agent

The agent uses four tools: `israel_rail`, `light_rail`, `rail_trip` and `web_search`. Web search is only for train-related information the rail tools don't have (strikes, closures, fares, station facilities), never for train times. Each run is capped at 5 model calls, 4 tool calls and 1 web search (`RAIL_LIMITS` in `rail.config.ts`).

### Limits

- **Per user**: 10 requests per 5 minutes
- **Global**: 300 requests per hour
- **Conversation memory**: in-memory (`MemorySaver`), cleared after 30 minutes without activity
- **Locations**: not saved

Rate limits and the Israel Rail search cache use Redis when `REDIS_URL` is set, and fall back to memory otherwise.

## Configuration

### Environment Variables

```bash
# Required
RAIL_TELEGRAM_BOT_TOKEN=your-token
MONGO_DB_URL=mongodb://...
OPENAI_API_KEY=sk-...

# Optional
GOOGLE_MAPS_API_KEY=...          # places, nearest stations, walking routes and station maps
REDIS_URL=redis://...            # search cache and rate limits
NOTIFIER_TELEGRAM_BOT_TOKEN=...  # questions and answers forwarded to the developer
```

## Getting Started

### 1. Create Bot Token

- Open [@BotFather](https://t.me/botfather)
- Create new bot and copy token

### 2. Run the Bot

```bash
LOCAL_ACTIVE_BOT_ID=RAIL npm run dev
```

On startup the bot sets its Telegram description and short description in Hebrew and English, and warms the light rail timetable.

## Commands

| Command | Description |
|---------|-------------|
| `/start` | Onboarding on first use, then a short how-to |
| `/actions` | Switch language and contact the developer |
| `/privacy` | What the bot stores and who processes your messages |

## Database

**Database name**: `Rail`

**Collections**:
- `User` - Telegram user details, chosen language and onboarding progress
- `BotProfile` - Hash of the bot avatar last uploaded to Telegram, so it is only re-uploaded when it changes

## Scheduled Tasks

None.

## Next Steps

- [Bots Overview](/bots/overview)
- [AI Tools](/development/ai-tools)
