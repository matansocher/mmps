# Chatbot — Deep Dive

A single-agent, tool-using Telegram AI assistant built on **LangChain / LangGraph**, with durable MongoDB memory, conversation summarization, and per-turn token/cost observability.

This page goes deeper than the [Chatbot overview](/bots/chatbot) — it explains the AI concepts, the LangGraph runtime, and the design tradeoffs behind the feature, so you can reason about (or explain) it end-to-end.

## 1. What it is (30-second version)

The **chatbot** is one of seven Telegram bots in the `mmps` monorepo. It's a **conversational AI assistant** that users message on Telegram. Under the hood it's a **ReAct agent** (Reason + Act) that can call **41 tools** — weather, Gmail, Google Calendar, reminders, sports predictions, Spotify, GitHub automation, Polymarket, and more.

Key engineering properties:

- **Durable memory** — conversation state persists in MongoDB across restarts/deploys (LangGraph checkpointer), keyed per user.
- **Long-term memory** — durable facts about the user are stored separately and added to the system prompt.
- **Guardrails** — secrets are redacted, third-party content is marked untrusted, and side effects are blocked in a turn that read it.
- **Bounded context** — old turns are compressed into a running summary instead of being dropped (summarization middleware).
- **Observability** — every turn's token usage and USD cost is metered and stored, with a weekly report DM'd to the owner.
- **Multimodal** — accepts text, photos (sent to the model as image blocks), documents, and voice/audio (transcription).
- **Proactive** — 25+ cron jobs push nightly summaries, football updates, reminders, earthquake alerts, etc.

## 2. AI/LLM concepts glossary

| Term | What it means (and how it shows up here) |
|------|------------------------------------------|
| **LLM** | Large Language Model. Here: OpenAI `gpt-6-luna` via `ChatOpenAI`, reasoning effort `none`, `temperature: 0.2` (low = more deterministic). |
| **Agent** | An LLM that decides *which action to take next* in a loop, rather than emitting one answer. It can call tools, read results, and iterate. |
| **ReAct** | *Reasoning + Acting* pattern: the model interleaves "thought → tool call → observation → thought…" until it can answer. This is exactly what `createAgent()` builds. |
| **Tool / function calling** | Structured functions the LLM can invoke. The model outputs a JSON tool call; the runtime executes the real code and feeds the result back. Defined with `tool()` + a **Zod** schema. |
| **LangChain** | Framework for composing LLM apps (models, tools, prompts, callbacks, structured output). |
| **LangGraph** | LangChain's **stateful graph runtime**. An agent is a compiled state graph of nodes (LLM node, tool node) with edges. Enables loops, persistence (checkpointers), and middleware. |
| **Checkpointer** | Persists graph state after each step, keyed by `thread_id`. Enables durable, resumable conversations. Here: `MongoDBSaver`. |
| **Thread** | An isolated conversation identity. Here `thread_id = chatId` (a Telegram user ⇒ their own memory). |
| **Context window** | Max tokens the model can attend to. Grows with history — hence summarization to stay under budget. |
| **Token** | Sub-word unit of text; billing + context are measured in tokens. Tracked as `tokensIn`/`tokensOut`. |
| **System prompt** | Instructions that define the agent's role/behavior, prepended to every call. Here a short prompt with general behavior only; tool-specific rules live in each tool's description. |
| **Structured output** | Forcing the LLM to return schema-valid JSON. Here the agent's own final step does it via a per-call `responseFormat` (a `final_reply` tool call). |
| **Callback handler** | Hooks into the LangChain run lifecycle (LLM start/end, tool start/end/error) for logging, metering, streaming. |
| **Middleware** | Logic injected into the agent graph. The chatbot runs ten: summarization, memory context, call limits, guardrails, tool retries and more (see section 4). |
| **Recursion limit** | Cap on agent loop iterations (default 100) to prevent infinite tool-calling loops. |
| **Temperature** | Sampling randomness. Low (0.2) → focused, repeatable; high → creative, varied. |

## 3. Architecture & file map

The feature lives in `src/features/chatbot/` and follows the repo's **Controller → Service → Agent** layering plus shared AI infrastructure in `src/shared/ai/`.

| File | Responsibility |
|------|----------------|
| `chatbot.init.ts` | Manual DI wiring. Opens Mongo connections, builds the checkpointer, creates service/controller/scheduler, boots the bot and starts the job worker. |
| `chatbot.controller.ts` | grammY handlers: `/start`, text, photo, document, audio/voice, inline-button callbacks, message reactions and Telegram Business messages. Answers only the owner. Wraps calls in `MessageLoader` (reaction + typing + loader) and shows a tool checklist through `ToolStatusReporter`. |
| `chatbot.service.ts` | The brain. Builds the model, the middleware stack, and the agent service. `processMessage()` runs a turn; `recordProactiveMessage()` adds a scheduled message to the thread without running the agent. |
| `agent/agent.ts` | The **AgentDescriptor**: name, general-behavior system prompt, and the array of 41 tools (`whatsapp` only when `WHATSAPP_DIGEST_ENABLED=true`). |
| `agent/factory.ts` | `createAgentService()` — calls LangChain `createAgent()` and wraps the compiled graph. |
| `agent/service.ts` | `AiService` — thin wrapper over the compiled graph: `invoke`/`stream`/`getState`, builds `RunnableConfig` (thread_id, callbacks, recursion limit). |
| `agent/checkpointer.ts` | `createChatbotCheckpointer()` — Mongo-backed persistence (`PruningMongoDBSaver`), db `Chatbot`, 30-day TTL, keeps only the 2 newest checkpoints per thread. |
| `agent/memory-context.ts`, `pii-guard.ts`, `untrusted-content.ts`, `tool-retry.ts`, `dangling-tool-calls.ts`, `safe-summarization.ts`, `structured-response.ts` | One custom middleware each. |
| `agent/confirm-action.ts`, `agent/thread-gate.ts` | Approval check for sending email and deploying; keeps scheduled messages from overlapping an agent turn on the same thread. |
| `reply-stream/` | `ReplyStream` — shows the reply as a live Telegram draft while the model writes it. |
| `model-prices/` | Parses OpenAI's price page, compares it with the stored prices, and handles the approval buttons. |
| `reply-actions/`, `receipts/`, `reaction-controls/` | Next-step and retry buttons, receipts for created reminders and events, and reactions that work as requests. |
| `jobs/` | Handlers for the [job queue](/architecture/patterns#background-jobs-queue): due reminders, video summaries, delayed retries, exercise snoozes, WhatsApp transcription replies. |
| `email-cleanup/`, `email-digest/`, `secretary/`, `whatsapp/` | Email proposals and digest, Telegram Business chats, personal WhatsApp. |
| `chatbot-scheduler.service.ts` | 25+ cron jobs (node-cron) for proactive messages. |
| `schedulers/*.ts` | Individual scheduled tasks (daily summary, football, reminders, usage report…). |
| `chatbot.config.ts` | Bot config, summarization thresholds, usage kill-switch, summary prompt. |
| `utils.ts` | `formatAgentResponse()` — extracts the final message + tool results from the graph output. |
| `shared/ai/utils/` | `ToolCallbackHandler`, `UsageCallbackHandler`, model pricing. |
| `shared/ai/usage/` | Usage record type, Mongo repo (`usage` collection, 90-day TTL), aggregation. |

**Message path:**

```
Telegram → ChatbotController (grammY) → MessageLoader
        → ChatbotService.processMessage()
            → AiService.invoke()
                → LangGraph ReAct agent (model + tools + middleware)
                    ↕ MongoDBSaver checkpointer (per thread_id)
            → formatAgentResponse()  +  recordModelUsage()
        → sendRichMessage() back to Telegram
```

## 4. The ReAct agent & LangGraph runtime

The whole "brain" is created by one LangChain call in `factory.ts`:

```ts
const agent = createAgent({
  model,                    // ChatOpenAI (gpt-6-luna)
  tools,                    // 41 Zod-schema tools
  systemPrompt: descriptor.prompt,
  checkpointer,             // MongoDBSaver — durable state
  middleware,               // see the stack below
});
return new AiService(agent, { name, callbacks });
```

`createAgent()` compiles a **LangGraph state graph** implementing the ReAct loop:

1. **Agent (LLM) node** — the model reads the message history + system prompt and either answers or emits tool calls.
2. **Conditional edge** — if there are tool calls → go to the tool node; otherwise → END.
3. **Tool node** — executes the requested tool(s), appends their outputs as `ToolMessage`s, loops back to the LLM node.

The graph's shared state is `MessageState = { messages: BaseMessage[] }` — an append-only list of Human/AI/Tool/System messages. This loop repeats until the model produces a final answer or hits a limit.

**Middleware stack** (in order, from `chatbot.service.ts`):

| Middleware | What it does |
|------------|--------------|
| `createSafeSummarizationMiddleware` | Compresses old turns (section 9). |
| `createMemoryContextMiddleware` | Appends long-term memory facts to the system prompt of every model call. |
| `modelCallLimitMiddleware` | Max 8 model calls per turn (`CHATBOT_MODEL_CALL_LIMIT`), then a graceful exit. |
| `toolCallLimitMiddleware` | Max 12 tool calls per turn (`CHATBOT_TOOL_CALL_LIMIT`); the model can still answer. |
| `createPiiGuardMiddleware` | Redacts credit cards in user input and credentials in tool results. |
| `createConfirmActionMiddleware` | Holds back an email until the recipient was shown to the user, and a deploy until the user mentioned one. |
| `createUntrustedContentMiddleware` | Wraps third-party tool output and blocks side effects after reading it. |
| `createToolRetryMiddleware` | Retries read-only tools on transient errors (section 7). |
| `createDanglingToolCallsMiddleware` | Patches tool calls that never got a result (e.g. a restart mid-turn), which OpenAI would otherwise reject on every later turn. |
| `createStructuredResponseMiddleware` | Optional schema'd final reply (section 13). |

For tool calls the first middleware is the outermost: retry runs closest to the tool, then the result is wrapped as untrusted, then credentials are redacted. Each turn is also bounded by the `recursionLimit` (100 graph steps) and a 180s wall-clock deadline (`CHATBOT_TURN_TIMEOUT_MS`).

::: tip Why LangGraph over plain function-calling?
Because you get **persistence, resumability, middleware injection, and loop control for free**. The "graph" abstraction is what makes durable memory and mid-loop summarization possible without hand-rolling a state machine.
:::

## 5. The Agent Descriptor pattern

Agents are described by a plain data object, decoupling *what the agent is* from *how it's built*:

```ts
export type AgentDescriptor = {
  name: string;
  description?: string;
  prompt: string;                                  // system prompt
  tools: ClientTool[];
};

export function agent(): AgentDescriptor {
  return { name: 'CHATBOT', description: '…', prompt: AGENT_PROMPT, tools: [weatherTool, gmailTool, /* …41 */] };
}
```

The **system prompt** is kept short: role, context injection, timezone (`Asia/Jerusalem`), language and tone. Everything tool-specific — trigger phrases, call sequences, confirmations, defaults (e.g. reminders default to 18:00), reply formatting, and the GitHub "implement/review" label workflow — lives in **each tool's own `description`**, so the model reads a rule right where it picks the tool. This is **prompt engineering as configuration**, co-located with the code it describes.

## 6. Factory & AiService wrapper

- **`factory.ts`** — Turns a descriptor + options into a runnable service. Defaults `checkpointer` to in-memory `MemorySaver` if none is passed (used by other bots); the chatbot passes the Mongo one.
- **`service.ts` (`AiService`)** — Thin wrapper around the compiled graph. Its job is to build the `RunnableConfig`: sets `configurable.thread_id`, merges default + per-call callbacks, and applies the recursion limit. Exposes `invoke`, `stream`, `getState`.

::: tip Separation of concerns
`AgentDescriptor` = declarative config, `factory` = construction, `AiService` = runtime config/invocation. Same infra is reused by other bots (chilli), which is why it lives in a factory rather than being inlined.
:::

## 7. Tools with Zod schemas

Every tool is a `tool(runner, { name, description, schema })` where `schema` is a Zod object and **every field has `.describe()`** — those descriptions are what the LLM reads to decide arguments.

```ts
const schema = z.object({
  action: z.enum(['create','list','complete','delete','edit','snooze']).describe('The action to perform'),
  message: z.string().optional().describe('The reminder text (required for create/edit)'),
  dueDate: z.string().optional().describe('ISO 8601 local time e.g. 2025-01-15T14:30:00'),
});
async function runner({ action, message, dueDate }: z.infer<typeof schema>): Promise<string> { /* switch(action) */ }
export const reminderTool = tool(runner, { name: 'smart_reminders', description: '…', schema });
```

Conventions worth calling out:

- **Action-enum pattern** — one tool exposes many operations via an `action` enum (keeps the tool count manageable vs. one tool per operation).
- **Return strings (usually JSON strings)** — tools return serialized results; errors are caught and returned as `{ success:false, error }` so a failing tool degrades gracefully instead of throwing.
- **Retries** — tools that do throw go through `createToolRetryMiddleware()` (`agent/tool-retry.ts`). Read-only calls listed in `READ_ONLY_TOOL_ACTIONS` (tool name → `true` or a list of read-only `action` values, e.g. `gmail: ['list']`) are retried up to twice with exponential backoff (500ms, 1s, capped at 4s) on transient errors: timeouts, dropped connections (`ECONNRESET`, `ETIMEDOUT`, undici socket errors, `fetch failed` with such a cause), HTTP 408/425/429 and 5xx except 501. Calls with side effects and unlisted tools never are, so they can't run twice. Every exception becomes an error `ToolMessage`: non-transient errors keep LangChain's default text (`Error: …\n Please fix your mistakes.`); transient ones tell the model "temporarily unavailable, don't call it again this turn" (read-only) or "unknown whether it went through, don't repeat it" (side effects). That conversion matters: once a middleware wraps tool calls, LangChain re-raises tool exceptions and the whole turn would fail. Tools that catch their own errors and return `{ success: false }` are invisible to the middleware.
- **Zod = validation + schema** — the same schema both validates args and is converted to the JSON schema sent to the model for function calling.

Tools live in `src/shared/ai/tools/{name}/`, are re-exported from a barrel, and registered in `agent.ts`. The 41 registered tools group into: personal/productivity (calendar, gmail, reminders, contacts, meetups, recipes, exercise, exercise-analytics, memory, whatsapp), media/social (spotify, spotify-podcast, social, video-summary), information/web (weather, earthquake, web-search, browse-url, places), travel (hotel-watcher, israel-rail, light-rail, restaurant-booking), sports/games (competitions, top players, football-follows, football-transfers, match summary/prediction, makavdia, nba, wolt, worldly, game-releases, game-price-watcher, game-scores), markets (polymarket), dev (github).

## 8. Memory — the MongoDB checkpointer

This is the flagship "durable state" feature. LangGraph checkpointers snapshot the graph state after every step so a conversation survives process restarts.

```ts
export class PruningMongoDBSaver extends MongoDBSaver {
  async put(config, checkpoint, metadata) {
    const result = await super.put(config, checkpoint, metadata);
    // delete this thread's checkpoints + writes older than the new checkpoint's parent
    await this.pruneOlderThan(threadId, checkpointNs, parentCheckpointId);
    return result;
  }
}

export async function createChatbotCheckpointer(): Promise<MongoDBSaver> {
  const client = await getMongoClient();
  const checkpointer = new PruningMongoDBSaver({ client, dbName: 'Chatbot', ttl: THIRTY_DAYS_IN_SECONDS });
  await checkpointer.setup();  // creates collections/indexes
  return checkpointer;
}
```

- Replaces the default in-RAM `MemorySaver` (which loses history on restart/deploy).
- State is keyed by `thread_id` — derived from the Telegram `chatId`, so each user has isolated memory.
- **30-day TTL** — old threads auto-expire (Mongo TTL index) for privacy + storage hygiene.
- **Pruning** — a full snapshot is written after *every* graph step (each LLM call, each tool call), but resuming only reads the latest. `PruningMongoDBSaver` deletes everything older than the new checkpoint's parent after each save, so a thread holds 2 snapshots instead of hundreds. Checkpoint ids are uuid6 (time-ordered), so `$lt` on the id means "older". Prune failures are logged and never fail the turn. `src/features/chatbot/scripts/prune-checkpoints.ts` is a one-off backfill for data written before pruning existed (dry run by default, `--apply` to delete).

::: warning Sharp edge — init ordering
The checkpointer is built **before** `provideTelegramBot()` in `init`. grammY locks the bot against new listeners once `bot.start()` polling begins, so an `await` between starting the bot and registering handlers would let polling win the race and make `controller.init()` throw. Ordering the async work carefully is the fix — a concrete example of a subtle init-order concurrency bug.
:::

::: tip Type-cast at a boundary
The official saver pins mongodb v6 types while the repo uses v7; the runtime API is compatible, so the client is cast `as never` at that one boundary — a pragmatic, well-commented escape hatch.
:::

### Long-term memory

Separate from the thread: short standalone facts about the user, in db `Chatbot`, collection `Memories`, with no TTL. The model manages them with the `memory` tool (`remember` / `recall` / `update` / `forget`) and the user with `/memory`. `createMemoryContextMiddleware()` adds them to the system prompt on every model call, newest first, up to 100 facts (`CHATBOT_MEMORY_MAX_FACTS`) or 8,000 characters (`CHATBOT_MEMORY_MAX_CHARS`). They are never stored as messages, so they aren't checkpointed or summarized away and edits apply immediately.

### Guardrails

- **Redaction** (`pii-guard.ts`) — credit card numbers in the user's message and credentials (API keys, tokens, private keys) in tool results are replaced before the model sees them. Emails and phone numbers are kept, because Gmail and contacts need them.
- **Spotlighting** (`untrusted-content.ts`) — output from `web_search`, `browse_url`, `social`, `football_transfers`, and the read actions of `gmail`, `calendar`, `whatsapp` and `github` listed in `UNTRUSTED_TOOL_ACTIONS` is wrapped in `<untrusted_content>`. The system prompt tells the model to treat it as data only.
- **Taint rule** (`untrusted-content.ts`) — once a turn has read untrusted content, any call not listed in `READ_ONLY_TOOL_ACTIONS` is blocked until the user confirms in a new message. Two everyday lookups are exempt (`ALLOWED_AFTER_SOURCE`): after reading the calendar, `calendar` and `smart_reminders` stay usable; after looking up WhatsApp names (`find_contact`, `find_group`, `list_nicknames`, `recent_chats`, `list_settings`), `calendar`, `smart_reminders` and `whatsapp` do. Inviting calendar guests is never exempt, because it emails other people.
- **Explicit approval** (`confirm-action.ts`) — `gmail` `send` is blocked unless the recipient address appeared in the bot's previous reply, and `github` `deploy` unless the user's message or that reply mentions deploying. The model is told to ask instead.
- **Known addresses only** (`known-url.ts`) — once untrusted content is anywhere in the conversation, `browse_url` only opens an address the user, a scheduled message or a tool result gave the model (not one the model passed into a tool itself). A composed address could otherwise carry private data to its host.
- **No remote media** (`utils.ts`, `replaceRemoteMedia`) — images and other media in a reply become plain links before sending, because Telegram would load them (and leak data in their URL) as soon as the message is sent.
- **SSRF guard** (`@core/utils` `fetchPublicUrl`) — `browse_url` and the TikTok video download resolve each host and refuse private, loopback and link-local addresses, re-checking every redirect hop.
- **Alerts** (`guardrail-notifier.ts`) — each trigger sends the owner a Telegram message directly, at most once a minute per event.

## 9. Context bounding — summarization middleware

Persisting everything forever would blow the context window and cost. So the service registers LangChain's `summarizationMiddleware` into the agent graph, behind a safe wrapper. If the summary call fails, LangChain returns an error string and would replace the whole thread with it; the wrapper drops that update and keeps the original history.

```ts
const summarization = createSafeSummarizationMiddleware({
  model: this.summaryModel,                                      // gpt-6-luna, no custom temperature
  trigger: [
    { tokens: CHATBOT_CONFIG.summarization.triggerTokens },      // ~24k (primary bound)
    { messages: CHATBOT_CONFIG.summarization.triggerMessages,    // ~40  (OR fallback)
      tokens: CHATBOT_CONFIG.summarization.messageTriggerMinTokens }, // AND ~16k (2x keep)
  ],
  keep: { tokens: CHATBOT_CONFIG.summarization.keepTokens },     // ~8k
  summaryPrompt: CHATBOT_SUMMARY_PROMPT,
});
```

- Bounded by **tokens**, not message counts: a single retained turn can carry a base64 image or a full transcript, so a message-only limit doesn't bound the context window or the size of the MongoDB checkpoint document (16 MiB limit). The trigger array is **OR'd** — summarize when the history exceeds **~24k tokens** OR passes **~40 messages** while holding at least **~16k tokens** (2× keep, so a retained tail of short messages can't re-trigger every turn) — and `keep` is token-based (**~8k**) so the retained tail fits a real budget.
- Summaries run on a separate `ChatOpenAI` instance of the same model (`CHAT_MODEL`, `gpt-6-luna`, reasoning effort `none`, no custom temperature).
- The summary is written back into state and **persisted by the checkpointer** — old turns are compressed in Mongo, not deleted.
- This **replaced** an older manual "drop-oldest" truncation (`truncateThread`) — the middleware does it *inside* the graph loop.
- The summary prompt is tuned to preserve durable facts (name, location, health, diet, open tasks, decisions) and to **keep the original language** (Hebrew stays Hebrew).
- Each summary logs metadata only (message count, estimated tokens before→after, duration) under `chatbot:safe-summarization`.
- Tunable via `CHATBOT_SUMMARY_TRIGGER_TOKENS` / `CHATBOT_SUMMARY_TRIGGER_MESSAGES` / `CHATBOT_SUMMARY_KEEP_TOKENS`.

::: tip Checkpointer vs. summarization
Two complementary things: the **checkpointer = persistence** (state survives restarts); **summarization = context bounding** (state stays small enough to fit + stay cheap). Together: lossless-on-important-facts, bounded-size, durable memory.
:::

## 10. Threads, context injection & dev isolation

In `processMessage()` each user message is enriched before hitting the agent:

```ts
const contextualMessage = `[Context: User ID: ${chatId}, Time: ${formattedTime} (${DEFAULT_TIMEZONE})]\n\n${message}`;
const threadId = isProd ? chatId.toString() : `dev-${chatId.toString()}`;
```

- **Context injection** — user id + current local time are prepended so the model can reason about "today", "tomorrow", timezone, and personalization without a tool call.
- **Dev/prod thread isolation** — local runs prefix `dev-` so test conversations don't pollute the user's real memory thread.

## 11. Callback handlers (observability hooks)

LangChain callbacks tap the run lifecycle. Three custom handlers:

- **`ToolCallbackHandler`** — Hooks `handleToolStart/End/Error`. Times each tool, optional logging, and forwards to user-supplied `onToolStart/onToolEnd/onToolError`. The chatbot uses only `onToolError` (logs failures) and keeps logging off. Attached as a **default callback** when the agent is built.
- **`UsageCallbackHandler`** — Hooks `handleLLMEnd` (sums `usage_metadata` input/output tokens **per model**) and `handleToolStart` (counts tool calls). One instance per **user turn**, passed as a **runtime callback** to `invoke`. Exposes `summary()` with rolled-up cost.
- **`ReplyStream`** — Makes LangChain stream the model calls of a chat turn and passes the text to `MessageStreamer`, which updates a Telegram draft about once a second. Text under 20 characters isn't shown, text written before a tool call is dropped, and remote media is replaced as in the final reply. The controller stops the draft and then sends the full reply. The summary model has streaming disabled, so a summary never appears in the chat.

::: tip Default vs runtime callbacks
`AiService` merges **default callbacks** (set at build time, e.g. tool logging) with **per-invoke callbacks** (e.g. the per-turn usage handler). This is why usage is measured per turn but tool-error logging is global.
:::

## 12. Token & cost observability

A full metering pipeline (shared across bots but registered by the chatbot):

```
per turn: new UsageCallbackHandler  →  invoke(agent, { callbacks:[handler] })
handler sums tokens per model across the whole ReAct loop (incl. summarization LLM call)
→ recordModelUsage({ source:'chatbot', chatId, handler, durationMs })
    → logs "💰 usage …"  +  fire-and-forget saveUsageRecord() to Mongo
        → collection usage (db Chatbot), 90-day TTL
```

- **Pricing** — prices live in the `model-prices` collection (db `Chatbot`) and are loaded into memory at boot. `DEFAULT_PRICES` in `model-pricing.ts` seeds missing models and is the fallback when Mongo can't be read. `computeModelCost()` splits input into cached, cache-write and uncached tokens and bills each at its own rate. `resolveModelPrice()` matches **dated snapshots only** (`gpt-4.1-mini-2025-04-14` → `gpt-4.1-mini`) — siblings such as `gpt-5-mini` need their own entry, because inheriting `gpt-5` rates would overstate their cost 5x. Unknown model → cost 0 + a warn (never crashes).
- **Monthly price update** — a cron (`schedulers/model-pricing-check.ts`, 1st at 10:00) fetches OpenAI's docs markdown twin (`https://developers.openai.com/api/docs/pricing.md`) and compares the chat, transcription, image and web-search prices with the stored ones. Normal changes are saved, used right away and reported to the owner. A change of more than 3x, or to zero, keeps the old price until the owner taps approve. A price missing from the page keeps the old one and is reported. Deterministic parse, no AI in the loop; past usage records keep the cost computed at the time.
- **Instrumented sources** — one per feature, prefixed with the bot (`chatbot-chat`, `chatbot-football`, `rail`, `learner-tutor`, …). LangChain runs are recorded through the callback handler; the `@services/openai` helpers (`getResponse`, web search, image, transcription) record themselves with `recordUsage`, using their own prices for audio minutes, images and web searches. Only embeddings are not metered.
- **Record fields** — `source, chatId, model, tokensIn/Out/Total, tokensCached, cost, durationMs, llmCalls, toolCalls, createdAt`.
- **Aggregation** — `aggregateUsage()` groups by source + user + day (Asia/Jerusalem) via a Mongo aggregation pipeline.
- **Weekly report** — a Saturday 22:30 cron (`schedulers/usage-summary.ts`) DMs the owner a 12-week spend chart and a 7-day breakdown per bot and feature, compared with the average of the 3 weeks before.
- **Kill-switch** — `CHATBOT_USAGE_TRACKING=false` disables it. Fire-and-forget writes mean metering never blocks or breaks a reply.

::: warning Nuance
There's no official LangChain package for cost tracking — the callback handler *is* the implementation. Also: non-chatbot bots only persist usage when the chatbot is booted (it registers the `Chatbot` Mongo connection); otherwise writes fail silently.
:::

## 13. Structured output (same run, no 2nd pass)

`processMessage()` is overloaded. Without a schema it returns a normal `ChatbotResponse`. With a Zod schema, the schema travels in the invocation `context` and `createStructuredResponseMiddleware()` (`agent/structured-response.ts`) sets it as the `responseFormat` for that run only. The agent's **final step** then answers by calling a `final_reply` tool (LangChain `toolStrategy`), with every tool result in view — no extra model call re-parsing the reply text:

```ts
const result = await this.aiService.invoke(contextualMessage, { threadId, responseSchema, ... });
return { response: formatAgentResponse(result), structured: result.structuredResponse };
```

- The caller's schema is wrapped in an envelope `{ message, data }`, since the tool call replaces the reply text. The middleware swaps the tool call back to plain `message` text before it is checkpointed, so the thread history stays readable, and returns `data` as `structuredResponse`.
- It uses `toolStrategy`, not `providerStrategy`: OpenAI's JSON-schema `response_format` forces every bound tool into strict mode, which rejects tools with optional fields (e.g. weather's `date`).
- `structuredResponse` is not checkpointed, so it can't leak from a previous run. If the run ends without it (e.g. the model-call limit), `processMessage` throws.

No scheduler passes a schema today: `football-update` and `makavdia-update` now build their text with a one-off `getResponse` call.

## 14. Multimodal input/output

| Input | Handling |
|-------|----------|
| **Text** | Straight to `processMessage()`. |
| **Photo** | Download → base64 data URL → passed to the agent as an image block (`processMessage(prompt, chatId, { images })`). |
| **Document** | Checked for type and size, then `FileSummaryService` builds a prompt for the agent: PDFs and text files as extracted text, image files as image blocks. |
| **Voice/Audio** | Download → `getTranscriptFromAudio()` (Whisper-style transcription) → feed transcript into the agent. |

Every handler wraps work in `MessageLoader` — instant reaction emoji, a "typing…" action, a delayed loader message, and auto-cleanup — so the user gets feedback during slow tool/LLM calls. `ToolStatusReporter`, a per-turn callback, keeps one checklist message with each tool's state and outcome, and removes it before the reply. Replying to an earlier message prepends its text as `[Replying to: "..."]`. Images built from tool results (`tool-images/`) are sent first, then the text goes back via `sendRichMessage` (markdown-safe with fallbacks).

## 15. Proactive schedulers (cron)

`ChatbotSchedulerService` registers 25+ `node-cron` jobs (all in `Asia/Jerusalem`). They build their message **outside the agent**, with plain code or a one-off `getResponse` call, and send it. Those that record it call `recordProactiveMessage()`, which appends the final text to the user's thread tagged `[Scheduled message: <source>, sent <time>]` (cut at 6,000 characters), so a follow-up like "tell me more about #3" works. The exercise reminder (19:00) is the exception: it still runs the agent through `processMessage()`. The main jobs:

| Job | Schedule | What |
|-----|----------|------|
| Nightly summary | 23:00 | A short AI-written front page (skipped if it fails), then tomorrow's weather, calendar, birthdays and unfinished reminders, built without AI. |
| Football | 12:59 / 23:59 | Match-card image with a short AI caption, for the followed leagues and teams. Results can be covered by a spoiler. |
| Reminders / events | every 15m | Upcoming-event alerts, and a safety net for due reminders. Reminders are normally sent on time by a queued job. |
| Earthquake monitor | every 15m | USGS day-summary feed with a 17-minute lookback and event-ID deduplication. |
| Polymarket | Mon 16:05 | Weekly price updates for subscribed markets. |
| Social digest | 22:45 | Per chat: a text digest of new posts (Twitter/Telegram summarized, YouTube/TikTok listed), then (optionally) up to 5 of the newest new **TikTok videos** attached as playable Telegram videos. A per-chat/per-date `DigestDelivery` record fixes the selection and snapshots each video (idempotent across restarts, atomic claim so concurrent runs can't double-send); download is SSRF-guarded + byte-capped, with a link-only fallback so the source link is always delivered. Disabled by default; enable with `CHATBOT_VIDEO_DIGEST=true`. Tweets with photos (up to 5 newest) follow as Telegram albums sent by url, same record/claim lifecycle with a link-only fallback. Kill switch: `CHATBOT_IMAGE_DIGEST=false`. |
| Transfer news | collect :15 hourly, send 21:00 | Collects notable rumours from the live transfer feed (`isNotableRumour`: a top-5 league club, a notable player and a real chance), looking back at most 24 hours. The digest is one rich-text table per deal stage, with a plain-text fallback. Each stage appears in 2 digests, then moves from `PendingRumour` to `SentRumour` so it isn't announced again. |
| WhatsApp digest | 00/09/12/15/18/21:00 | Only with `WHATSAPP_DIGEST_ENABLED=true`. Summarizes the chats since the last digest; plus event-reminder suggestions at 08:00 and follow-up suggestions at 20:00. See [WhatsApp](/bots/chatbot#whatsapp-personal-number). |
| Usage report | Sat 22:30 | 12-week spend chart and weekly cost per bot and feature. |
| Email cleanup | 12:00 / 20:00 | Up to 50 unread inbox emails from the last 3 days that weren't checked yet, via `getResponse` with `CHAT_MODEL`, batches of 20, `store: false`. Sends only ID, sender, subject and snippet as untrusted data. The structured result must contain every input ID exactly once, otherwise the batch is skipped and retried on the next run. `spam` / `advertisement` above 0.75 confidence is **proposed**, not deleted: the owner taps delete or keep (`EmailCleanupProposals`), and only then is it trashed, 5 at a time. Emails that pass are recorded in `EmailSpamChecks`. The owner is warned only if every batch failed. |
| Email digest | after each cleanup | Up to 30 unscanned emails from the last 3 days (no promotions or social), batches of 10, first 2,000 characters of each body. Unread emails wait until the spam filter has passed them. Login codes and password resets are dropped by subject before the model sees them, and the model flags the rest. Suggests events (skipping ones already on the calendar), reminders and owed replies, with buttons. |
| Birthdays | 18:00 | Today's all-day calendar events with "birthday" in the title, sent with confetti. |
| Secretary digest | 23:30 | Per-chat summary of the day's Telegram Business messages, with one-tap actions. See [Telegram Business](/bots/chatbot#telegram-business-secretary). |

Earthquake requests within the last 24 hours use USGS's real-time `all_day.geojson` feed, filtering by time and magnitude and applying the requested ordering and limit locally. Older ranges still use the FDSN query API. [USGS recommends summary feeds](https://earthquake.usgs.gov/fdsnws/event/1/) for automated applications because they offer better performance and availability than custom queries. Feeds refresh every minute, so the newest events may not appear immediately. The monitor overlaps polls by two minutes to catch delayed publication, without re-alerting already-seen event IDs.

Both endpoints have a 10-second timeout per attempt and at most two retries (500ms and 1s backoff) for timeouts, connection failures, HTTP 408/429, and 5xx except 501. Permanent errors and malformed responses fail immediately; exhausted retries remain errors, not an empty earthquake list. USGS logs include endpoint, attempt, elapsed time, error code and HTTP status to distinguish transport timeouts from upstream failures. No stale-data fallback is used: a shared USGS outage can still interrupt checks, and outages longer than the monitor's lookback can leave missed alerts. If failures persist, use these logs to assess upstream availability and whether a recovery lookback or a separate provider is needed.

::: tip Pattern to remember
**Share the thread, not the run.** Schedulers used to send prompts through `processMessage()`, which put those prompts and their tool output in the user's conversation. Appending only the final text keeps the history clean and still gives the agent context for follow-ups.
:::

### Social media follower (collect → digest)

The chatbot follows accounts on 4 platforms and DMs one daily digest instead of real-time notifications. It runs in two phases:

- **Collect (silent).** `schedulers/social-media-collect.ts` — `socialMediaCollect(platforms)` runs on per-platform crons (twitter + youtube `30 11,15,19,23`, tiktok `30 18`, telegram `30 * * * *`). It diffs new posts against the subscription's `lastSeenId` / `lastSeenAt` and stores them in db `Chatbot`, collection `PendingPost`; nothing is sent. Pending rows are inserted **before** `lastSeen` advances, and `createPendingPosts` dedupes by `platform + username + chatId + postId`, so a crash re-collects rather than loses posts.
- **Diffing rules.** Twitter/TikTok ids are chronological snowflakes, compared with `BigInt(id) > BigInt(lastSeenId)` (this also neutralizes pinned posts). Telegram post ids are sequential per channel and compared numerically. YouTube video ids are not chronological, so YouTube diffs by `lastSeenAt` against the official RSS feed (`getVideosFromRSS`, free, no quota).
- **Digest.** `schedulers/social-media-digest.ts`, cron `45 22 * * *`. Pending posts are grouped per chat and per followed account. Telegram and Twitter get an AI key-points summary (`getResponse` with `CHAT_MODEL`; `targetKeyPointsCount` gives about 1 bullet per 10 posts, min 2, max 10), written in the posts' own language, with a raw listing as fallback if the AI call fails. YouTube and TikTok are listed one line per post with a link. One combined Markdown message is sent, then exactly the rows it sent are deleted: posts collected after 22:45 roll into the next day, an empty day sends nothing, and a send failure keeps everything for tomorrow. TikTok video attachments and tweet image albums follow the text (see the table above).
- **Subscriptions.** `shared/social-follower/` holds the `SocialSubscription`, `PendingPost` and `DigestDelivery` collections and their repository functions (`SocialPlatform = 'tiktok' | 'twitter' | 'youtube' | 'telegram'`). They are managed through the single `social` tool (`platform` = `twitter` / `tiktok` / `youtube` / `telegram`) via its subscribe / unsubscribe / list actions, keyed to `MY_USER_ID`.
- **Data sources.** Telegram → `@services/telegram-scraper` (t.me/s web preview, no auth). Twitter → `@services/twitter-scraper` (anonymous GraphQL, then an optional logged-in session via `X_AUTH_TOKEN` / `X_CT0` cookies, then a Nitter fallback; no key). YouTube → RSS for collecting, Supadata-backed `@services/youtube` for tool actions. TikTok → RapidAPI `@services/tiktok` (metered free tier, mind the quota).

## 16. Boot lifecycle (manual DI)

No framework/IoC container — `initChatbot()` wires everything by hand:

1. Open all needed Mongo connections in parallel (`Promise.all`), ensure the indexes and load the model prices.
2. Build the **checkpointer** (await it here, before the bot starts — race-condition fix).
3. `provideTelegramBot()` (memoized grammY bot; starts polling).
4. Construct `ChatbotService(checkpointer, sendGuardrailAlert)` → `ChatbotController` → `ChatbotSchedulerService`.
5. `controller.init()` registers handlers; `scheduler.init()` registers cron; the job worker starts; init Octokit.
6. Start the WhatsApp collector if `WHATSAPP_DIGEST_ENABLED=true`.

Only boots in prod, or locally when `LOCAL_ACTIVE_BOT_ID=CHATBOT`.

## 17. Design tradeoffs

| Decision | Why / tradeoff |
|----------|----------------|
| Single agent, 41 tools | Simpler than a multi-agent orchestrator (the type system supports an `OrchestratorDescriptor`, but the chatbot uses one flat agent). Risk: a long tool list can confuse routing, and the tool schemas cost roughly 17k tokens on every model call. Mitigated by per-tool rules in each tool's description, prompt caching, and the routing eval (`npm run eval:chatbot`). |
| Summarize vs. truncate | Summarizing preserves long-term facts at the cost of an extra LLM call. Chosen because it's a *personal* assistant where remembering user facts matters. |
| Mongo checkpointer + 30-day TTL + pruning | Durable across deploys; TTL bounds storage & respects privacy; pruning keeps 2 snapshots per thread. Tradeoff: memory of very old conversations is intentionally lost, and checkpoint history (time travel/replay) isn't kept. |
| Fire-and-forget usage writes | Observability must never slow or break a user reply; accept rare lost records. |
| Low temperature (0.2) | Assistant/tool-routing wants determinism & correctness over creativity. |
| `gpt-6-luna` (reasoning effort `none`) | Cheap + fast for a high-frequency personal bot; the large tool schemas make token cost matter, hence summarization + metering. Effort `none` keeps `temperature` and Chat Completions tool calling supported. |
| Tools return error strings, not throws | A failing tool degrades gracefully — the agent can apologize / try alternatives instead of crashing the turn. |

## 18. Likely interview questions & crisp answers

**Q: What is a ReAct agent and how does it differ from a single LLM call?**
A single call returns one answer. A ReAct agent loops: it reasons, decides to call a tool, reads the tool result, and repeats until it can answer. LangGraph compiles this into a state graph with an LLM node, a tool node, and a conditional edge. Each turn is bounded by a recursion limit (100), 8 model calls, 12 tool calls and a 180s deadline.

**Q: How does the bot remember conversations across restarts?**
A LangGraph **MongoDBSaver checkpointer** snapshots graph state after each step, keyed by `thread_id` (the Telegram chatId). On the next message it reloads that thread's state. Older snapshots are pruned after each save (only the latest is ever read), and a 30-day TTL expires stale threads.

**Q: The context window is limited — how do you handle long conversations?**
`summarizationMiddleware`: past ~24k tokens (or ~40 messages holding at least ~16k tokens) it compresses the oldest turns into a running summary and keeps the most recent ~8k tokens verbatim. The summary is persisted by the checkpointer, so we bound tokens without dropping important facts.

**Q: How are tools defined and how does the model know when to use them?**
Each tool is `tool(runner, { name, description, schema })` with a Zod schema where every field is `.describe()`d. Those descriptions (which carry each tool's trigger phrases and usage rules) are converted to JSON schema for OpenAI function-calling; the model emits a tool call, the runtime executes it, and the result re-enters the loop.

**Q: How do you track cost?**
A per-turn `UsageCallbackHandler` sums `usage_metadata` tokens per model across every LLM call in the loop. `recordModelUsage` multiplies by a per-model price table (only dated snapshots map to their base model, so `gpt-5-mini` never inherits `gpt-5` prices) and fire-and-forget stores a record in Mongo. A weekly cron DMs a breakdown.

**Q: How would you add a new capability?**
Create `src/shared/ai/tools/{name}/{name}.tool.ts` with a Zod schema + runner, export it from the barrel, add it to the `tools` array in `agent.ts`, and put its usage rules in the tool's `description`. List its read-only actions in `READ_ONLY_TOOL_ACTIONS`, and add it to `UNTRUSTED_TOOL_ACTIONS` if it returns third-party text. No graph changes needed — the ReAct loop picks it up automatically.

**Q: What's the difference between the checkpointer and the summarization middleware?**
Checkpointer = **persistence** (durable, resumable state per thread). Summarization = **context bounding** (keeps the state small & cheap). Orthogonal concerns that combine into durable-but-bounded memory.

**Q: How does it handle images / voice?**
Voice is transcribed with `getTranscriptFromAudio` and handled like a typed message. Photos go straight to the agent as image blocks, so the main model sees the image itself.

**Q: What happens if a tool fails?**
Many tools catch their own errors and return `{ success:false, error }` as a string. Tools that throw go through `createToolRetryMiddleware()`: read-only calls are retried up to twice on transient errors, calls with side effects never are, and every exception becomes an error `ToolMessage`. Either way the agent sees the error as an observation and the turn doesn't crash.

## 19. The 60-second whiteboard pitch

> It's a Telegram AI assistant built as a **LangGraph ReAct agent**. A user message enters through a grammY controller, gets enriched with user-id and local time, and is passed to a single agent wired with **41 Zod-schema tools**. The agent runs a reason→act loop: the LLM decides whether to call tools, the tool node executes them, results re-enter the loop until it answers.
>
> State lives in a **MongoDB checkpointer** keyed per user, so memory survives restarts, with a 30-day TTL. To stay within the context window I use **summarization middleware** that compresses old turns into a running summary while keeping recent ones verbatim — durable but bounded memory. Durable facts about the user live in a separate **long-term memory** added to the system prompt. Every turn is metered by a **callback handler** that sums tokens per model and stores cost in Mongo, with a weekly report.
>
> It's multimodal — photos go straight to the model, voice is transcribed first — and proactive: cron schedulers push summaries, digests, and reminders, and record what they sent in the same thread. **Guardrails** redact secrets and block side effects after the agent reads untrusted content. Adding a capability is a new tool file, one line in the agent descriptor, and an entry in the read-only list.

## Next Steps

- [Chatbot Overview](/bots/chatbot)
- [Architecture Overview](/architecture/overview)
- [AI Tool Development](/development/ai-tools)
- [All Bots](/bots/overview)
