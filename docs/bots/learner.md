# Learner

**Learning Bites** - Turns study guides into short lessons with spaced-repetition reviews.

## Overview

Learner bot delivers bite-sized lessons from two study guides — **System Design** and **AI Engineering** (focused on interview preparation) — on Telegram, when you ask for them. Each bite is rated, and the rating schedules the next review. A companion mini-app (`apps/learner-web`) lets you browse and study the full curriculum, with progress synced to the bot.

## Features

- 📚 **Next Bite** - `/today` sends the next bite to study (due reviews first, then new bites, then ones still being learned, in curriculum order)
- 👋 **Instant First Bite** - `/start` sends a bite right after the welcome message
- 💪 **Ratings** - Each bite has **Got it** / **Fuzzy** / **Nope** buttons. Reviews are spaced SM-2-lite style: Nope → 1 day, Fuzzy → 3 days, Got it → 7 days, growing ×2.2 with each consecutive Got it
- 🚀 **Mini App** - `/app` opens the Learner web app, served at `/learner/*`
- 🔄 **Progress Sync** - The bot and the mini-app share progress through `/api/learner/progress`, authenticated with Telegram WebApp `initData` (an `X-Learner-Dev-User` header is accepted outside production)

## Configuration

### Environment Variables

```bash
# Required
LEARNER_TELEGRAM_BOT_TOKEN=your-token
MONGO_DB_URL=mongodb://...

# Optional
NOTIFIER_TELEGRAM_BOT_TOKEN=your-token   # admin notifications (starts, ratings, failures)
```

## Getting Started

### 1. Create Bot Token

- Open [@BotFather](https://t.me/botfather)
- Create new bot and copy token

### 2. Run the Bot

```bash
LOCAL_ACTIVE_BOT_ID=LEARNER npm run dev
```

To work on the mini-app, run `npm run dev:learner-web` (it proxies `/api/learner` to `http://localhost:3000`).

## Commands

| Command | Description |
|---------|-------------|
| `/start` | Start and get the first bite |
| `/today` | Get the next bite |
| `/app` | Open the mini-app |

## Database

**Database name**: `Learner`

Collections:
- `Progress` - Per-user bite states, streak and last study date
- `PracticeAttempts` - Answers, grades and tutor messages from practice mode
- `PracticeStats` - Per-question practice stats and due dates

## Next Steps

- [Bot Overview](/bots/overview)
- [Architecture](/architecture/overview)
- [All Bots](/bots/overview)
