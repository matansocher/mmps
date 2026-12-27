# Bots Overview

MMPS includes 7 Telegram bots plus bot-less web features. Each bot lives in `src/features/{name}/` and is initialized only when `IS_PROD=true` or `LOCAL_ACTIVE_BOT_ID` matches its uppercase ID. Savings, Zika, Claims, the WhatsApp webhook and the MCP server are initialized independently of bot selection.

## The Bots

### 1. **Chatbot** - AI-Powered Assistant
The main conversational assistant with LangGraph, Mongo-backed memory, and many tools.
- **Features**: Weather, reminders, calendar, Gmail, sports, recipes, GitHub, media tools, and usage metering
- **Database**: `Chatbot` for checkpoints/usage plus shared feature databases
- **[Learn more →](/bots/chatbot)**

### 2. **Chilli** - Hebrew Cat Persona
A playful Hebrew persona bot that replies as the user's cat.
- **Features**: Hardcoded persona prompt, OpenAI mini model
- **Database**: None
- **[Learn more →](/bots/chilli)**

### 3. **Coach** - Sports Analytics & Predictions
Real-time sports data with match summaries, standings, and daily updates.
- **Features**: Match summaries, competition tables, custom league subscriptions, mini-app launcher
- **Database**: `Coach`
- **[Learn more →](/bots/coach)**

### 4. **Wolt** - Restaurant Notifications
Watches Wolt restaurants and notifies when tracked restaurants open.
- **Features**: Restaurant search, subscriptions, availability alerts, expiry cleanup
- **Database**: `Wolt`
- **[Learn more →](/bots/wolt)**

### 5. **Worldly** - Geography Education
Interactive geography quiz bot.
- **Features**: Map, US map, flag, capital, random games, fire mode, daily quizzes
- **Database**: `Worldly`
- **[Learn more →](/bots/worldly)**

### 6. **Learner** - Learning Bites
Telegram bot plus a mini-app (`apps/learner-web`, served at `/learner/*`) that delivers short learning bites from guides such as System Design and AI Engineering. `/today` sends the next bite and `/app` opens the mini-app. Progress syncs through `/api/learner/progress`.
- **Database**: `Learner` (`Progress`, `PracticeAttempts`, `PracticeStats`)
- **[Learn more →](/bots/learner)**

### 7. **Rail** - Israel Rail Trip Planner
A public Hebrew/English bot that answers train questions by text, voice or shared location: Israel Railways, the Tel Aviv light rail Red Line, and trips that combine the two. Each result has buttons for later trains, the way back and a live train map.
- **Features**: LangGraph agent with the `israel_rail`, `light_rail`, `rail_trip` and `web_search` tools, onboarding, per-user and global rate limits
- **Database**: `Rail`
- **[Learn more →](/bots/rail)**

### **Savings** - Shared Portfolio Rebalancer
Password-protected React application served at `/savings/*` for managing one shared family portfolio with real ILS values.
- **Features**: Reactive rebalancing, explicit saves, revision conflict protection, shared-password authentication
- **Database**: `Savings`
- **[Learn more →](/bots/savings)**

### **Earth** - Find the Country Quiz
The Worldly bot's Telegram mini app (`/globe`, `/start`, menu button): a geography quiz on a 3D globe served at `/earth/*` by `initWorldly`, built on CesiumJS. Spin the political map and click the country you are asked for. Modes are picked from a plain menu: Daily challenge, Classic, Continent sprint, Name it and Continent cleanup (the continent modes expand to list each continent). Players earn XP and levels and build a collection of found countries, all stored on the device.
- **Database**: `Worldly` (`GlobeProgress`, synced from the device)
- **[Learn more →](/bots/earth)**

### **Stickers** - WhatsApp Sticker Vault
A shared WhatsApp sticker vault on Meta's Cloud API webhook at `GET/POST /whatsapp-webhook`. Users save stickers, tag them with words or emojis, and search the tags to get the stickers back. The webhook plumbing (verification, signature check, allowlist) is the shared `registerWhatsAppWebhook` from `@services/whatsapp`.
- **Database**: `Whatsapp`
- **[Learn more →](/bots/stickers)**

### **Zika** - Redesign Showcase
Static React showcase at `/zika/*` with three redesign options (bold, catalog, friendly) for zika.co.il, in Hebrew RTL. The cart is client-side only and checkout links to the real shop.
- **Database**: none
- **[Learn more →](/bots/zika)**

### **MCP Server** - Personal Tools over MCP
A remote [Model Context Protocol](https://modelcontextprotocol.io) endpoint at `POST /mcp` that exposes the chatbot's calendar, reminders, memory and exercise tools, plus birthdays and AI usage, to MCP clients. Enabled only when `MCP_API_KEY` is set.
- **Database**: `Chatbot`
- **[Learn more →](/bots/mcp)**

## Running Bots

### Development Mode (One Bot)

```bash
LOCAL_ACTIVE_BOT_ID=CHATBOT npm run dev
```

Replace `CHATBOT` with one of: `CHILLI`, `COACH`, `WOLT`, `WORLDLY`, `LEARNER`, `RAIL`.

### Production Mode (All Bots)

```bash
IS_PROD=true npm start
```

Production initializes all 7 Telegram bots. Savings, Zika, Claims, the WhatsApp webhook and the MCP server initialize in development and production.

## Bot Architecture

Most bots follow this shape:

```
features/{bot}/
├── {bot}.init.ts              # Initialization
├── {bot}.controller.ts        # Telegram handlers
├── {bot}.service.ts           # Business logic
├── {bot}-scheduler.service.ts # Scheduled tasks when needed
├── {bot}.config.ts            # Configuration
└── types.ts                   # Type definitions
```

Mini-app bots also register Express routes and serve their SPA from `apps/{name}-web/dist`.

## Configuration

Each Telegram bot has a `BOT_CONFIG` in its config file:

```typescript
export const BOT_CONFIG = {
  id: 'CHATBOT',
  name: 'Chatbot',
  token: 'CHATBOT_TELEGRAM_BOT_TOKEN',
};
```

## Database Isolation

MongoDB uses the shared connection string:

```bash
MONGO_DB_URL=mongodb://...
```

Current bot databases:
- `Chatbot` - Chatbot LangGraph checkpoints, token/cost usage records, and the shared domains its tools use (reminders, trainer, cooker, followers, …)
- `Coach` - Coach users and subscriptions
- `Jobs` - Background job queue, used by the chatbot
- `Learner` - Learner progress, practice attempts and practice stats
- `Rail` - Rail bot users (language, onboarding) and bot profile state
- `Savings` - Shared portfolio settings and holdings
- `Whatsapp` - WhatsApp sticker vault
- `Wolt` - Wolt users and subscriptions
- `Worldly` - Geography content, subscriptions, game logs and Earth globe progress

Chatbot also connects to the `Coach`, `Wolt` and `Worldly` databases because its AI tools read those domains.

## Environment Variables

```bash
# Required for persistence
MONGO_DB_URL=mongodb://...

# Bot tokens
CHATBOT_TELEGRAM_BOT_TOKEN=...
CHILLI_TELEGRAM_BOT_TOKEN=...
COACH_TELEGRAM_BOT_TOKEN=...
WOLT_TELEGRAM_BOT_TOKEN=...
WORLDLY_TELEGRAM_BOT_TOKEN=...
LEARNER_TELEGRAM_BOT_TOKEN=...
RAIL_TELEGRAM_BOT_TOKEN=...

NOTIFIER_TELEGRAM_BOT_TOKEN=...

# Bot-less Savings app
SAVINGS_APP_PASSWORD=...

# MCP server (unset disables /mcp)
MCP_API_KEY=...
```

## Next Steps

Select a bot to explore:
- **[Chatbot](/bots/chatbot)** - AI assistant with tools
- **[Chilli](/bots/chilli)** - Hebrew cat persona
- **[Coach](/bots/coach)** - Sports analytics
- **[Wolt](/bots/wolt)** - Restaurant alerts
- **[Worldly](/bots/worldly)** - Geography education
- **[Learner](/bots/learner)** - Learning bites
- **[Rail](/bots/rail)** - Israel Rail trip planner
- **[Savings](/bots/savings)** - Shared portfolio rebalancer
- **[Earth](/bots/earth)** - Find-the-country globe quiz
- **[Stickers](/bots/stickers)** - WhatsApp sticker vault
- **[MCP Server](/bots/mcp)** - Calendar, reminders, memory and exercise over MCP

Or explore:
- **[Architecture](/architecture/overview)** - System design
- **[Development](/development/contributing)** - Contributing
- **[Deployment](/deployment/production)** - Production setup
