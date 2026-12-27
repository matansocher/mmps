# Architecture Patterns

Core patterns and best practices used throughout MMPS.

## Manual Dependency Injection

Each bot uses initialization functions to set up its services, controllers, and schedulers.

### Pattern Example

```typescript
// features/chatbot/chatbot.init.ts
export async function initChatbot(): Promise<void> {
  // 1. Create connections
  await Promise.all([
    createMongoConnection('Chatbot'),
    connectGithubMcp().catch((err) => console.error(err)),
  ]);

  // 2. Create services (business logic)
  const chatbotService = new ChatbotService();

  // 3. Create controllers (request handlers)
  const chatbotController = new ChatbotController(chatbotService);

  // 4. Create schedulers (background tasks)
  const chatbotScheduler = new ChatbotSchedulerService(chatbotService);

  // 5. Initialize (register handlers, start crons)
  chatbotController.init();
  chatbotScheduler.init();
}
```

### Main Entry Point

Conditionally load bots in `src/index.ts`:

```typescript
const shouldInitBot = (config: { id: string }) => isProd || env.LOCAL_ACTIVE_BOT_ID === config.id;

if (shouldInitBot(chatbotBotConfig)) await initChatbot();
if (shouldInitBot(coachBotConfig)) await initCoach();
// ... other bots
```

**Benefits**:
- No IoC container overhead
- Simple and explicit
- Easy to debug
- Full TypeScript support

## Service Layer Architecture

MMPS uses a three-layer pattern: Controller → Service → Repository.

### Controllers (Telegram Handlers)

```typescript
export class ChatbotController {
  private readonly bot = provideTelegramBot(BOT_CONFIG);
  
  constructor(private readonly chatbotService: ChatbotService) {}

  init(): void {
    this.bot.command('start', (ctx) => this.startHandler(ctx));
    this.bot.on('message', (ctx) => this.messageHandler(ctx));
    this.bot.on('callback_query', (ctx) => this.callbackHandler(ctx));
  }

  private async startHandler(ctx: Context): Promise<void> {
    const { chatId, userDetails } = getMessageData(ctx);
    await ctx.reply('Welcome to Chatbot!');
  }

  private async messageHandler(ctx: Context): Promise<void> {
    const { text, chatId } = getMessageData(ctx);
    const response = await this.chatbotService.processMessage(text, chatId);
    await ctx.reply(response);
  }
}
```

**Key Points**:
- Register grammY handlers in `init()`
- Use `ctx` methods when context is available
- Delegate business logic to service

### Services (Business Logic)

```typescript
export class ChatbotService {
  private readonly logger = new Logger(ChatbotService.name);
  private readonly aiService: AiService;

  constructor() {
    this.aiService = createAgentService(agent(), { model: new ChatOpenAI() });
  }

  async processMessage(message: string, chatId: number): Promise<string> {
    try {
      const response = await this.aiService.invoke(message);
      await saveConversation(chatId, message, response);
      return response;
    } catch (err) {
      this.logger.error(`Processing failed: ${err}`);
      return 'An error occurred';
    }
  }
}
```

**Key Points**:
- Contains all business logic
- Uses Logger for errors/info
- Calls repositories for data access
- Handles errors gracefully

### Repositories (Data Access)

```typescript
// functions, not classes
function getCollection(): Collection<Conversation> {
  return getMongoCollection<Conversation>('Chatbot', 'conversations');
}

export async function createConversation(data: CreateConversationData): Promise<void> {
  return getCollection().insertOne({
    ...data,
    createdAt: new Date(),
    status: 'active',
  });
}

export async function getConversationHistory(userId: number, limit: number = 10): Promise<Conversation[]> {
  return getCollection()
    .find({ userId })
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();
}

export async function updateConversation(id: ObjectId, updates: Partial<Conversation>): Promise<void> {
  await getCollection().updateOne({ _id: id }, { $set: updates });
}
```

**Key Points**:
- Use functions, not classes
- One collection per repository file
- Clear function names (create, get, update, delete)
- Type-safe with generics

## Scheduled Tasks (Cron)

Use `node-cron` for background jobs:

```typescript
import cron from 'node-cron';
import { DEFAULT_TIMEZONE } from '@core/config';

export class ChatbotSchedulerService {
  constructor(private readonly chatbotService: ChatbotService) {}

  init(): void {
    // Run at 23:00 every day
    cron.schedule(`0 23 * * *`, () => this.sendDailySummary(), { 
      timezone: DEFAULT_TIMEZONE 
    });

    // Run at 12:59 and 23:59 every day
    cron.schedule(`59 12,23 * * *`, () => this.updateFootballData(), {
      timezone: DEFAULT_TIMEZONE
    });

    // Run every 5 minutes
    cron.schedule(`*/5 * * * *`, () => this.processPendingReminders());
  }

  private async sendDailySummary(): Promise<void> {
    try {
      const summary = await this.chatbotService.generateDailySummary();
      // Send to users
    } catch (err) {
      console.error('Daily summary failed:', err);
    }
  }

  private async updateFootballData(): Promise<void> {
    // Update logic
  }

  private async processPendingReminders(): Promise<void> {
    // Process logic
  }
}
```

**Key Points**:
- Schedule in `init()` method
- Always use try-catch
- Log errors to console
- Use `DEFAULT_TIMEZONE` for consistency

## Background Jobs (Queue)

Work that runs once, at a given time, or must survive a restart goes through the MongoDB-backed queue in `@core/queue`:

```typescript
// src/shared/jobs/definitions.ts: the job's type and payload
export const reminderDueJob = defineJob({ type: 'reminder-due', schema: z.object({}) });

// Anywhere: queue it
await enqueueJob(reminderDueJob, {}, { runAt: dueDate, dedupeKey: `reminder-due:${dueDate.getTime()}` });

// In the feature that runs it: register the handler
new JobWorker().register(reminderDueJob, { run: () => sendDueReminders(bot, chatbotService) }).start();
```

**Key Points**:
- Jobs run **at least once**: a crash can repeat a job, so handlers must tolerate that
- 3 attempts by default (`maxAttempts` per job), with a delay that starts at 15 seconds and doubles up to 10 minutes. `onDead` runs after the last one
- A second job with the same `dedupeKey` is ignored
- Up to 3 jobs run at once per worker. It wakes when a job is queued in the same process or becomes due, and checks the database at least once a minute
- Stored in db `Jobs`, collection `Job` (`JobDev` outside production, so local runs never take production jobs). Finished jobs are deleted after 14 days
- The chatbot runs the only worker today (`src/features/chatbot/jobs/`), and stops it on shutdown

## Configuration Pattern

Each bot has a dedicated config file:

```typescript
// features/chatbot/chatbot.config.ts
export const BOT_CONFIG: TelegramBotConfig = {
  id: 'CHATBOT',
  name: 'Chatbot',
  token: 'CHATBOT_TELEGRAM_BOT_TOKEN',
  description: 'AI-powered chatbot assistant',
  commands: {
    START: { 
      command: '/start', 
      description: 'Start using the chatbot', 
      hide: true 
    },
    HELP: { 
      command: '/help', 
      description: 'Get help' 
    },
    STATUS: { 
      command: '/status', 
      description: 'Check bot status' 
    },
  },
};
```

**Used for**:
- Conditional bot loading
- Command registration
- Environment variable mapping
- Bot metadata

## AI Tools with Zod Validation

All AI tools use Zod for schema validation:

```typescript
import { tool } from '@langchain/core/tools';
import { z } from 'zod';

const weatherSchema = z.object({
  action: z.enum(['current', 'forecast']).describe('Weather action'),
  location: z.string().describe('City or location name'),
  date: z.string().optional().describe('Date in YYYY-MM-DD format'),
});

async function weatherRunner(input: z.infer<typeof weatherSchema>) {
  switch (input.action) {
    case 'current':
      return await getCurrentWeather(input.location);
    case 'forecast':
      return await getForecastWeather(input.location, input.date!);
  }
}

export const weatherTool = tool(weatherRunner, {
  name: 'weather',
  description: 'Get weather information for a location',
  schema: weatherSchema,
});
```

**Key Points**:
- Use `.describe()` on Zod fields
- Return clear, formatted strings
- Handle errors gracefully
- No side effects (read-only)

## LangGraph Agent Pattern (Chatbot)

The Chatbot uses LangGraph for orchestrating AI agents:

```typescript
// features/chatbot/agent/index.ts
export function createChatbotAgent() {
  const tools = [
    weatherTool,
    reminderTool,
    calendarTool,
    weatherTool,
    // ... more tools
  ];

  const model = new ChatOpenAI({ model: 'gpt-6-luna', reasoning: { effort: 'none' } }).bindTools(tools);

  const agent = createReactAgent({
    llmWithTools: model,
    tools,
    systemPrompt: `You are a helpful AI assistant...`,
    checkpointSaver: createChatbotCheckpointer(), // MongoDB-backed, durable across restarts
  });

  return agent;
}
```

**Benefits**:
- Durable memory persistence (MongoDB checkpointer; `MemorySaver` is the in-RAM fallback)
- Conversation summarization keeps context bounded as threads grow
- Cross-bot token/cost observability via a shared runtime usage callback handler (`shared/ai/usage/`)
- Automatic tool execution
- Clear state management
- Easy to test

## Error Handling Strategy

### Validation Errors (Fail Fast)

```typescript
if (!apiKey) throw new Error('API key not configured');
if (date > today) throw new Error('Cannot set reminder in the future');
```

### Service Errors (Log & Recover)

```typescript
async processMessage(message: string): Promise<Response> {
  try {
    return await this.aiService.invoke(message);
  } catch (err) {
    this.logger.error(`Service error: ${err}`);
    return { message: 'An error occurred', toolResults: [] };
  }
}
```

### Non-Critical Errors (Silent Fail)

```typescript
await connectGithubMcp().catch((err) => {
  console.error('GitHub MCP connection failed:', err);
  // Continue without GitHub features
});
```

## Type Safety with Readonly

```typescript
// Function parameter
export async function sendMessage(
  chatId: number,
  message: Readonly<MessageData>
): Promise<void> {
  // Cannot modify message
}

// Immutable object
const config: Readonly<BotConfig> = {
  id: 'CHATBOT',
  name: 'Chatbot',
};
```

## Proper Typing with External Libraries

Always use actual types from libraries instead of `any`. For Octokit:

```typescript
import { Octokit } from '@octokit/rest';

// ✅ CORRECT - Use response types from actual API calls
type GitHubIssueResponse = Awaited<ReturnType<Octokit['issues']['get']>>['data'];
type GitHubCommentResponse = Awaited<ReturnType<Octokit['issues']['createComment']>>['data'];

export function mapIssue(githubIssue: GitHubIssueResponse): Issue {
  return {
    id: githubIssue.id,
    number: githubIssue.number,
    title: githubIssue.title,
    // ... rest of mapping
  };
}

// ❌ WRONG - Avoid any
export function mapIssue(githubIssue: any): Issue {
  // ...
}
```

**Benefits**:
- Full IDE autocomplete
- Type-safe property access
- Catches refactoring errors
- Self-documenting code
- No runtime surprises

## Next Steps

- [Database Patterns](/architecture/database)
- [Code Style](/architecture/code-style)
- [Testing Guide](/development/testing)
