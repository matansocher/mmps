# Project Structure

Detailed breakdown of the MMPS directory structure.

## Root Structure

```
mmps/
├── src/                    # Source code
├── apps/                   # npm workspaces — Vite mini-apps (savings-web, earth-web, learner-web, zika-web, claims-web, coach-web)
├── docs/                   # VitePress documentation
├── dist/                   # Compiled JavaScript (generated)
├── test/                   # integration/, e2e/ and eval/ suites
├── coverage/               # Test coverage reports (generated)
├── .github/
│   └── workflows/          # GitHub Actions
├── .agents/
│   └── skills/             # Project-local agent skills (SKILL.md format)
├── .husky/                 # Git hooks
├── AGENTS.md               # Canonical agent instructions (CLAUDE.md, GEMINI.md, .github/copilot-instructions.md are symlinks)
├── package.json            # Dependencies and scripts
├── tsconfig.json           # TypeScript config
├── vitest.config.ts        # Test config (unit)
├── vitest.integration.config.ts # Test config (integration)
├── vitest.e2e.config.ts    # Test config (bot E2E)
├── vitest.eval.config.ts   # Test config (chatbot evals)
├── eslint.config.mjs       # Linting rules
└── .prettierrc.json        # Code formatting
```

## Source Structure

```
src/
├── core/                   # Core utilities and config
│   ├── config/            # Configuration
│   │   └── main.config.ts # Main configuration (timezone, env)
│   ├── mongo/             # MongoDB connection helpers
│   ├── queue/             # MongoDB job queue
│   ├── telemetry/         # OpenTelemetry and heap profiling (preloaded in prod)
│   ├── utils/             # Utility functions
│   │   ├── logger.ts      # Logger class
│   │   └── ...
│   └── ...                # express, openapi, services
│
├── features/              # Bot implementations (7 bots + web features)
│   ├── chatbot/           # AI-powered assistant bot
│   │   ├── agent/         # AI agent configuration
│   │   ├── schedulers/    # Scheduler implementations
│   │   ├── chatbot.init.ts              # Initialization
│   │   ├── chatbot.controller.ts        # Telegram handlers
│   │   ├── chatbot.service.ts           # Business logic
│   │   ├── chatbot-scheduler.service.ts # Scheduled tasks
│   │   ├── chatbot.config.ts            # Bot config
│   │   ├── types.ts                     # Type definitions
│   │   └── index.ts                     # Exports
│   │
│   ├── chilli/            # Cat persona bot (Hebrew)
│   ├── claims/            # Claims static app
│   ├── coach/             # Sports bot
│   ├── learner/           # Learning bites bot + mini-app
│   ├── mcp/               # Remote MCP server (calendar, reminders, memory, exercise)
│   ├── portfolio/         # Portfolio site contact form
│   ├── rail/              # Israel Rail trip planner bot
│   ├── savings/           # Shared MongoDB-backed portfolio SPA
│   ├── stickers/          # WhatsApp sticker vault (webhook)
│   ├── wolt/              # Restaurant bot
│   ├── worldly/           # Geography bot + Earth globe mini-app
│   └── zika/              # Zika redesign showcase
│
├── services/              # External service integrations (30+ services)
│   ├── telegram/          # grammY bot utilities (THE telegram service)
│   ├── telegram-client/   # MTProto user-mode client
│   ├── openai/            # OpenAI integration
│   ├── scores-365/        # Sports data API
│   ├── weather/           # Weather services
│   └── ...
│
├── shared/                # Cross-bot business logic
│   ├── ai/                # Agents, tools, usage tracking, utils
│   │   └── tools/         # Individual tools
│   │       ├── weather/
│   │       ├── reminders/
│   │       └── ...
│   ├── sports/            # Sports utilities
│   └── ...                # reminders, friends, etc.
│
└── index.ts               # Application entry point
```

## Feature Directory Pattern

Each bot follows this structure:

```
features/{bot}/
├── {bot}.init.ts                      # Initialization (DI setup)
├── {bot}.controller.ts                # Telegram handlers (grammY)
├── {bot}.service.ts                   # Business logic
├── {bot}-scheduler.service.ts         # Scheduled tasks (optional)
├── {bot}.config.ts                    # Bot configuration
├── types.ts                           # Type definitions
├── index.ts                           # Barrel exports
├── utils.ts                           # Bot-specific utilities
├── mongo/                             # Data access layer
│   └── {bot}.repository.ts            # Repository functions
├── agent/ (chatbot only)              # AI agent setup
└── schedulers/ (chatbot only)         # Multiple schedulers
```

## Service Directory Pattern

```
services/{name}/
├── constants.ts                       # Constants and configuration
├── types.ts                           # Type definitions
├── index.ts                           # Barrel exports
└── utils/                             # Utility functions (optional)
    ├── function-1.ts                  # Individual functions
    ├── function-2.ts
    ├── helpers.ts                     # Helper functions (e.g., mappers, validators)
    └── index.ts                       # Barrel exports
```

### Example: GitHub Service

```
services/github/
├── constants.ts                       # Repo owner/name, default labels
├── types.ts                           # Issue, PullRequest, IssueComment types
├── index.ts                           # Re-exports from utils
└── utils/
    ├── octokit.ts                     # Octokit client initialization
    ├── mappers.ts                     # Data transformation helpers
    ├── create-issue.ts                # createIssue() function
    ├── get-issue.ts                   # getIssue() function
    ├── update-issue.ts                # updateIssue() function
    ├── create-issue-comment.ts        # createIssueComment() function
    ├── create-pull-request-comment.ts # createPullRequestComment() function
    ├── list-issues.ts                 # listIssues() function
    ├── list-pull-requests.ts          # listPullRequests() function
    └── index.ts                       # Barrel exports
```

**Benefits of utils breakdown**:
- Single responsibility per file
- Easy to test individual functions
- Clear separation of concerns
- Scalable for adding more operations
- Each function handles its own error logging

### Service Catalog

| Service | Purpose |
| --- | --- |
| `adsb` | Live aircraft positions in a radius (adsb.lol, adsb.fi fallback; no key) |
| `booking` | Booking.com hotel search (RapidAPI) |
| `chart` | Canvas-rendered line charts |
| `earthquake-api` | USGS quake feed |
| `earthquake-map` | Canvas-based earthquake map rendering |
| `github` | Octokit + GitHub App auth |
| `gmail` | Gmail send/list/delete |
| `google-calendar` | Calendar CRUD |
| `google-places` | Place search + details (Places API New) |
| `http-retry` | `fetchText` and `retryTransient` helpers for transient HTTP failures |
| `igdb` | IGDB game data (Twitch auth) |
| `imgur` | Image upload |
| `ims` | Israel Meteorological Service |
| `israel-rail` | Israel Railways routes, stations, crowding, last train and train-map images |
| `light-rail` | Tel Aviv light rail Red Line timetable (GTFS), departures and nearest stations |
| `metacritic` | Game critic/user scores via Metacritic's undocumented web backend (no key) |
| `notifier` | Cross-bot notifier (`NOTIFIER_TELEGRAM_BOT_TOKEN`) |
| `openai` | OpenAI API helpers (usage-metered, except embeddings) |
| `playstation-store` | PlayStation Store prices |
| `polymarket` | Prediction markets |
| `rain-radar` | Rain radar imagery |
| `scores-365` | Football live scores |
| `spotify` | Spotify API + auth refresh |
| `telegram` | grammY bot utilities — the only Telegram bot service |
| `telegram-client` | MTProto client (user mode) for message history |
| `telegram-scraper` | Public channel posts via the t.me/s web preview (no key) |
| `tenor` | GIF search |
| `tiktok` | TikTok scraping (RapidAPI) + capped video download |
| `transfer-tracker` | Football transfer rumours |
| `twitter-scraper` | Key-less X/Twitter scraper (anonymous GraphQL + fallbacks) |
| `weather` | Weather aggregator over `weather-api` and `ims` |
| `weather-api` | weatherapi.com |
| `whatsapp` | WhatsApp Cloud API (Graph v20.0) + shared webhook helpers, plus the linked-device client (collector, contacts, sender, voice notes) for the chatbot's WhatsApp digest |
| `youtube` | YouTube transcripts + RSS |

## Shared Modules

`src/shared/` holds business logic reused across bots: `agenda-image`, `ai/` (agents, tools, usage, utils), `calendar-contacts`, `coach`, `cooker`, `flight-traffic`, `friends`, `game-price-watcher`, `game-releases`, `hotel-watcher`, `image-card`, `jobs` (background job definitions), `map-service`, `meet-friends`, `memories`, `polymarket-follower`, `rail-trip`, `reminders`, `social-follower`, `sports`, `spotify-follower`, `telegram-mini-app-auth`, `trainer`, `transfer-tracker`, `whatsapp-outbox`, `wolt`, `worldly`.

## AI Tools Structure

```
shared/ai/
├── tools/                             # All AI tools (30+ tool directories)
│   ├── weather/
│   │   └── weather.tool.ts
│   ├── reminders/
│   │   └── reminder.tool.ts
│   ├── calendar/
│   ├── github/
│   ├── social/
│   └── ...
│
├── usage/                             # Token/cost usage tracking (repository + record helpers)
└── utils/                             # AI utilities
    ├── tool-callback-handler.ts       # Tool execution callbacks
    ├── usage-callback-handler.ts      # Token usage metering
    └── model-pricing.ts               # USD-per-token pricing table
```

## Configuration Files

### TypeScript
- **tsconfig.json** - Main TypeScript config
- **tsconfig.build.json** - Build-specific config
- **Path aliases**: `@src/*`, `@core/*`, `@features/*`, `@services/*`, `@shared/*`, `@config/*`

### Code Quality
- **eslint.config.mjs** - ESLint rules (flat config)
- **.prettierrc.json** - Prettier formatting (200 char width, single quotes, semicolons)
- **.prettierignore** - Files to skip formatting

### Testing
- **vitest.config.ts** - Vitest unit-test configuration (`src/**/*.spec.ts`)
- **vitest.integration.config.ts** - Vitest integration suite (`test/integration/**/*.spec.ts`)
- **vitest.e2e.config.ts** - Vitest bot E2E suite (`test/e2e/**/*.spec.ts`)
- **test/e2e/harness/** - grammY mock harness for network-free bot tests
- **coverage/** - Generated test coverage reports

### Git & CI/CD
- **.github/workflows/ci.yml** - GitHub Actions for testing and linting
- **.husky/** - Git hooks
- **commitlint.config.cjs** - Commit message validation

## Import Paths

Use path aliases in imports:

```typescript
import { Logger } from '@core/utils';           // core utilities
import { initChatbot } from '@features/chatbot'; // features
import { openaiAPI } from '@services/openai';    // services
import { weatherTool } from '@shared/ai/tools';  // shared utilities
```

## Module Exports

Use barrel exports (`index.ts`) for clean imports:

```typescript
// ✅ CORRECT
import { ChatbotService } from '@features/chatbot';

// ❌ AVOID
import { ChatbotService } from '@features/chatbot/chatbot.service';
```

Each feature and service should export from `index.ts`:

```typescript
// features/chatbot/index.ts
export { BOT_CONFIG } from './chatbot.config';
export { initChatbot } from './chatbot.init';
export { ChatbotService } from './chatbot.service';
export * from './types';
```

## Next Steps

- [Code Style Guide](/architecture/code-style)
- [Naming Conventions](/architecture/naming-conventions)
- [Architecture Patterns](/architecture/patterns)
- [Database Patterns](/architecture/database)
