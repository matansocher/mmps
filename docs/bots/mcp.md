# MCP Server

**Calendar and Reminders over MCP** - A remote [Model Context Protocol](https://modelcontextprotocol.io) endpoint for MCP clients such as Claude.

## Overview

`initMcp(app)` serves the chatbot's `calendar` and `smart_reminders` tools at `POST /mcp`, so an MCP client can read and change the owner's Google Calendar and reminders. It is a bot-less web feature: it boots regardless of `LOCAL_ACTIVE_BOT_ID`, and only when `MCP_API_KEY` is set.

## How It Works

- **Transport**: stateless Streamable HTTP. Each request gets a fresh server and transport, so no session store is needed. `GET` and `DELETE /mcp` return `405`.
- **Tools**: the same LangChain tools the chatbot uses (`src/shared/ai/tools`), registered with their Zod schemas and descriptions. The calendar tool gets an extra note telling the client to list the events in its reply, because MCP clients don't receive the chatbot's agenda image.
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
MONGO_DB_URL=...       # reminders
GOOGLE_CALENDAR_CLIENT_EMAIL=...   # calendar credentials, as for the chatbot
GOOGLE_CALENDAR_PRIVATE_KEY=...
GOOGLE_CALENDAR_REFRESH_TOKEN=...
```

## Database

Connects to the `Chatbot` database for reminders.

## Next Steps

- [Chatbot](/bots/chatbot)
- [AI Tools](/development/ai-tools)
