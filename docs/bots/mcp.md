# MCP Server

**Calendar, Reminders, Memory and Exercise over MCP** - A remote [Model Context Protocol](https://modelcontextprotocol.io) endpoint for MCP clients such as Claude.

## Overview

`initMcp(app)` serves a set of the chatbot's tools at `POST /mcp`, so an MCP client can read and change the owner's calendar, reminders, long-term memory and workouts. It is a bot-less web feature: it boots regardless of `LOCAL_ACTIVE_BOT_ID`, and only when `MCP_API_KEY` is set.

## Tools

| Tool | What it does |
| --- | --- |
| `calendar` | Google Calendar events and invite contacts |
| `smart_reminders` | Reminders |
| `memory` | Long-term facts, shared with the chatbot |
| `exercise_tracker` | Log workouts, history and streaks |
| `exercise_analytics` | Weekly summary, achievements and records |
| `upcoming_birthdays` | Birthdays from the calendar in the next 30 days (up to 365). Read-only, MCP only |
| `weekly_ai_usage` | AI cost of the last 7 days per day and feature, against the 3 weeks before. Read-only, MCP only |

## How It Works

- **Transport**: stateless Streamable HTTP. Each request gets a fresh server and transport, so no session store is needed. `GET` and `DELETE /mcp` return `405`.
- **Tools**: the first five are the same LangChain tools the chatbot uses (`src/shared/ai/tools`); the last two live in `src/features/mcp/tools`. All are registered with their Zod schemas and descriptions. The calendar tool gets an extra note telling the client to list the events in its reply, because MCP clients don't receive the chatbot's agenda image. The memory tool tells it to call `recall` first, since stored facts aren't in its prompt.
- **Errors**: a tool error comes back as an MCP result with `isError: true`.

## Authentication

Every request must carry the key, in any of these forms:

- `Authorization: Bearer <MCP_API_KEY>`
- `Authorization: <MCP_API_KEY>`
- `x-api-key: <MCP_API_KEY>`

The key is compared in constant time. A missing or wrong key gets a `401` JSON-RPC error.

## Configuration

```bash
MCP_API_KEY=...        # openssl rand -hex 32; unset disables /mcp
MONGO_DB_URL=...       # reminders, memory, workouts and usage
GOOGLE_CALENDAR_CLIENT_EMAIL=...   # calendar credentials, as for the chatbot
GOOGLE_CALENDAR_PRIVATE_KEY=...
GOOGLE_CALENDAR_REFRESH_TOKEN=...
```

## Database

Connects to the `Chatbot` database for reminders, memory, workouts, calendar contacts and usage records.

## Next Steps

- [Chatbot](/bots/chatbot)
- [AI Tools](/development/ai-tools)
