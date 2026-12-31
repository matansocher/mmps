# MMPS — Multi-Purpose Telegram Bots

A TypeScript Node.js 24 app hosting **7 Telegram bots** plus an Express HTTP server (Swagger, mini-app SPAs, webhooks, an MCP endpoint). No framework — plain TS with manual DI.

**📚 [Full Documentation](https://matansocher.github.io/mmps/)** &nbsp;·&nbsp; **🤖 [AGENTS.md](./AGENTS.md)** (canonical onboarding for AI agents and humans) &nbsp;·&nbsp; **⚡ [Quick Start](#quick-start)**

## Quick Start

```bash
git clone https://github.com/matansocher/mmps
cd mmps
npm install

# Configure environment
cp .env.example .env          # then fill in values you need
# At minimum: MONGO_DB_URL, MY_EMAIL, LOCAL_ACTIVE_BOT_ID, the bot's *_TELEGRAM_BOT_TOKEN,
# and OPENAI_API_KEY.

# Run a single bot locally (IDs are UPPERCASE: CHATBOT, CHILLI, COACH, WOLT, WORLDLY, LEARNER, RAIL)
LOCAL_ACTIVE_BOT_ID=CHATBOT npm run dev
```

## Available Bots

| ID          | Description                                                                 |
|-------------|-----------------------------------------------------------------------------|
| `CHATBOT`   | AI assistant with 41 tools (weather, calendar, gmail, reminders, sports, github, polymarket, spotify, whatsapp, etc.) |
| `CHILLI`    | Persona bot — replies as the user's cat in Hebrew                           |
| `COACH`     | Sports analytics, predictions, schedules                                    |
| `WOLT`      | Wolt restaurant availability watcher + notifications                        |
| `WORLDLY`   | Geography quiz / education; also serves the Earth globe quiz mini app       |
| `LEARNER`   | Learning bites — short lessons from study guides with spaced-repetition reviews |
| `RAIL`      | Public Israel Rail + Tel Aviv light rail trip planner (Hebrew/English, text and voice) |

Plus bot-less web features, which boot regardless of `LOCAL_ACTIVE_BOT_ID`:
- **Savings** — a password-protected shared portfolio rebalancer (`apps/savings-web`) served at `/savings/*`.
- **Zika** and **Claims** — mini apps served at `/zika/*` and `/claims/*`.
- **Stickers** — a WhatsApp sticker vault on the `/whatsapp-webhook` Cloud API webhook.
- **MCP server** — the chatbot's calendar, reminders, memory and exercise tools over MCP at `/mcp` (enabled by `MCP_API_KEY`).

Bot guides on the docs site: <https://matansocher.github.io/mmps/bots/overview>.

## Architecture

- **Node.js 24.x** runtime, **TypeScript 5.9** (strict, ES2022).
- **grammY** for Telegram. All bot code uses `@services/telegram`.
- **LangChain / LangGraph** for agent + tool orchestration; the chatbot persists conversation memory in a Mongo-backed checkpointer.
- **MongoDB** native driver (no ODM). Each bot has its own database (`Chatbot`, `Coach`, `Wolt`, …).
- **Express 5** runs alongside the bots — Swagger UI, optional mini-app data routes per bot.
- **Manual DI** via per-feature `init*` functions in `src/index.ts`.
- **Observability** — OpenTelemetry ships traces, metrics, and logs to Grafana Cloud in production (bootstrapped via a `node --import` preload). Off locally.

Full architecture overview: <https://matansocher.github.io/mmps/architecture/overview>.

## Development

```bash
npm run dev                # tsx watch — local dev (single bot via LOCAL_ACTIVE_BOT_ID)
npm run dev:debug          # with --inspect
npm test                   # Vitest unit specs
npm run test:integration   # test/integration
npm run test:e2e           # grammY mock harness
npm run typecheck          # tsc --noEmit over src + tests
npm run lint               # ESLint
npm run lint:fix
npm run format             # Prettier
npm run build              # tsc + tsc-alias + mini-app builds
npm run docs:dev           # VitePress docs locally

# Mini-app workspaces
npm run dev:savings-web     # also: dev:learner-web, dev:earth-web, dev:zika-web, dev:claims-web, dev:coach-web
```

### For AI agents (Claude Code, Copilot, Cursor, …)

`AGENTS.md` at the repo root is the canonical onboarding doc — conventions, patterns, file layout, env vars, common gotchas. `CLAUDE.md`, `GEMINI.md` and `.github/copilot-instructions.md` are symlinks to it, so all agents read the same source.

If you change conventions or architecture, **update `AGENTS.md`** (the symlinks pick it up automatically).

### GitHub AI workflows

Two labels trigger OpenAI Codex automation (`.github/workflows/ai.yml`):

- **`review`** on a PR → AI code review.
- **`implement`** on an issue → AI generates an implementation PR.

### One-off scripts on production (e.g. the Wolt broadcast)

Standalone scripts under `src/**/scripts/` are compiled to `dist/` by the deploy build and can be run on a prod dyno **without the Heroku CLI** via the dashboard: **your app → More ▾ → Run console**.

Run the **compiled** file with plain `node` (not `tsx` — it's a devDependency and is pruned in production):

```bash
node dist/features/wolt/scripts/broadcast.js            # send to all configured users
node dist/features/wolt/scripts/broadcast.js <chatId>   # dry run — send only to that chat id
```

`src/features/wolt/scripts/broadcast.ts` sends a one-off message to the chat ids in the `WOLT_BROADCAST_CHAT_IDS` config var (edit `MESSAGE` and redeploy before running). It uses a bare bot API client (no polling, so it never conflicts with the live bot), throttles sends to stay under Telegram's rate limit, and skips users who blocked the bot. Always dry-run to your own chat id first.

## Documentation

VitePress site at **<https://matansocher.github.io/mmps/>**:

- [Getting Started](https://matansocher.github.io/mmps/guide/getting-started)
- [Architecture](https://matansocher.github.io/mmps/architecture/overview)
- [Bot Guides](https://matansocher.github.io/mmps/bots/overview)
- [Development](https://matansocher.github.io/mmps/development/contributing)
- [Deployment](https://matansocher.github.io/mmps/deployment/production)
