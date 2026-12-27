# AI Tools Development

Guide to creating and integrating AI tools.

## Overview

AI tools allow the chatbot to perform specific actions like getting weather, setting reminders, etc.

## Tool Structure

```typescript
// src/shared/ai/tools/{name}/{name}.tool.ts
import { tool } from '@langchain/core/tools';
import { z } from 'zod';

// 1. Define schema with Zod
const schema = z.object({
  location: z.string().describe('City or location name'),
  date: z.string().optional().describe('Date in YYYY-MM-DD format'),
});

// 2. Implement runner function
async function runner(input: z.infer<typeof schema>) {
  const { location, date } = input;
  
  // Fetch data from API
  const data = await getWeatherData(location, date);
  
  // Return formatted result
  return formatWeatherResponse(data);
}

// 3. Export tool
export const weatherTool = tool(runner, {
  name: 'weather',
  description: 'Get weather information for a location',
  schema,
});
```

## Schema Definition

Use `.describe()` for parameter descriptions:

```typescript
const schema = z.object({
  action: z.enum(['current', 'forecast']).describe('Weather type'),
  location: z.string().describe('City name or coordinates'),
  days: z.number().optional().describe('Number of forecast days (1-14)'),
});
```

## Best Practices

1. **Return formatted strings** - AI can read and format responses
2. **Handle errors gracefully** - Return error messages, don't throw
3. **Keep results concise** - Limit response length
4. **Validate input** - Use Zod for automatic validation
5. **Cache when possible** - Avoid redundant API calls

## Registering Tools

1. Export from the barrel `src/shared/ai/tools/index.ts`:

```typescript
export * from './weather/weather.tool';
```

2. Add to the tools array in `src/features/chatbot/agent/agent.ts`:

```typescript
import { weatherTool } from '@shared/ai/tools';

export function agent(): AgentDescriptor {
  const tools = [
    weatherTool,
    // ... other tools
  ];
  return { name: AGENT_NAME, prompt: AGENT_PROMPT, description: AGENT_DESCRIPTION, tools };
}
```

3. Put usage rules (when to use it, call sequences, confirmations, defaults, reply formatting) in the tool's own `description`. The system prompt in `agent.ts` holds only general behavior.

4. If the tool has read-only actions, list them in `READ_ONLY_TOOL_ACTIONS` (`src/features/chatbot/agent/tool-retry.ts`) so they are retried on transient errors. Unlisted tools are never retried.

::: tip
Use the `/scaffold-ai-tool` skill to generate all of this automatically.
:::

## Testing Tools

```typescript
describe('weatherTool', () => {
  test('should return current weather', async () => {
    const result = await weatherTool.invoke({
      action: 'current',
      location: 'New York',
    });
    expect(result).toContain('temperature');
  });
});
```

## Available Tools

38 tools are registered in `src/features/chatbot/agent/agent.ts` (`whatsapp` only when `WHATSAPP_DIGEST_ENABLED=true`), grouped by domain:

- **Personal / productivity**: calendar (can invite guests via `attendees`, by email or saved contact name), gmail, reminders, contacts, meetups, recipes, exercise, exercise-analytics, memory, whatsapp
- **Media / social**: spotify, spotify-podcast, social (Twitter/X, TikTok, YouTube and public Telegram channels in one tool), video-summary (YouTube and TikTok, runs in the background)
- **Information / web**: weather, earthquake, web-search, browse-url, places
- **Travel**: hotel-watcher, israel-rail, light-rail
- **Sports / games**: competitions-list, competition-matches, competition-table, competition-top-players, football-follows, match-summary, top-matches-for-prediction, match-prediction, makavdia, wolt, worldly, game-releases, game-price-watcher, game-scores
- **Markets**: polymarket
- **Dev tooling**: github

Some tools are exported from `src/shared/ai/tools/` but not registered in the chatbot (rain-radar, rail-trip, and the google-maps-place / google-place-details tools in `maps/`). The [Rail bot](/bots/rail) registers its own set (`israel_rail`, `light_rail`, `rail_trip`, `web_search`), and the [MCP server](/bots/mcp) exposes the calendar, reminders, memory and exercise tools plus two of its own.

## GitHub Tool

The GitHub tool enables AI-powered GitHub repository interactions.

### Configuration

Set GitHub App credentials in `.env`:

```bash
GITHUB_APP_ID=123456
GITHUB_APP_PRIVATE_KEY=-----BEGIN RSA PRIVATE KEY-----\n...\n-----END RSA PRIVATE KEY-----
GITHUB_APP_INSTALLATION_ID=456789
```

**Finding the Installation ID:**

**For Personal Account:**
1. Go to [github.com/settings/installations](https://github.com/settings/installations)
2. Click on your GitHub App installation
3. The URL will be: `https://github.com/settings/installations/{installation-id}`
4. Copy the installation ID from the URL

**For Organization:**
1. Go to `https://github.com/organizations/{org-name}/settings/installations`
2. Click on your GitHub App installation
3. The URL will be: `https://github.com/organizations/{org-name}/settings/installations/{installation-id}`
4. Copy the installation ID from the URL

**Alternative:** Check your GitHub App's webhook payloads for `installation.id`

### Actions

The GitHub tool supports 17 actions:

- `create_issue` - Create a new issue with title, body, labels, assignees
- `get_issue` - Get details of a specific issue
- `update_issue` - Update issue (title, body, state, labels)
- `comment_issue` - Add a comment to an issue
- `comment_pr` - Add a comment to a pull request
- `add_labels` - Add labels to an issue or pull request
- `list_issues` - List issues (filter by state, labels)
- `list_prs` - List pull requests (filter by state)
- `get_pr` - Get details of a specific pull request
- `get_pr_checks` - Get CI/CD status checks for a pull request
- `list_pr_files` - List files changed in a pull request
- `get_pr_reviews` - Get reviews for a pull request
- `merge_pr` - Merge a pull request (squash by default; `merge` / `rebase` via `mergeMethod`)
- `deploy` - Dispatch the Heroku deploy GitHub Actions workflow
- `list_workflow_runs` - List GitHub Actions runs (filter by workflow, branch, status)
- `get_workflow_run` - Get a run with its failed jobs, steps and annotations
- `get_job_log` - Get the error lines and tail of a job log

### Service Architecture

The GitHub service is organized into focused modules:

```
src/services/github/
├── constants.ts              # Repo config (matansocher/mmps)
├── types.ts                  # Type definitions
├── index.ts                  # Barrel exports
└── utils/
    ├── octokit.ts            # Octokit client
    ├── mappers.ts            # Data transformers
    ├── create-issue.ts
    ├── get-issue.ts
    ├── update-issue.ts
    ├── create-issue-comment.ts
    ├── create-pull-request-comment.ts
    ├── add-labels.ts
    ├── list-issues.ts
    ├── list-pull-requests.ts
    ├── get-pull-request.ts
    ├── get-pr-checks.ts
    ├── get-pr-reviews.ts
    ├── list-pr-files.ts
    ├── merge-pull-request.ts
    ├── list-workflow-runs.ts
    ├── get-workflow-run.ts
    ├── get-job-log.ts
    ├── extract-log-excerpt.ts
    ├── trigger-workflow.ts   # workflow_dispatch (deploy)
    └── index.ts              # Barrel exports
```

Each function has:
- Single responsibility
- Proper Octokit type definitions
- Individual error handling
- Logger instance
- Consistent response format

### GitHub AI Workflows

The chatbot can trigger automated GitHub Actions workflows:

**Code Review Workflow**
- Trigger: Add the `review` label to a pull request
- Action: Uses Codex to check the diff for bugs, security and performance issues, and posts a review comment
- Use case: Request AI-powered code review with natural language like "review this PR" or "analyze this pull request"

**Implementation Workflow**
- Trigger: Add the `implement` label to an issue
- Action: Uses Codex to generate implementation code and create a new pull request
- Use case: Request implementation generation with natural language like "implement this issue" or "generate code for this"

Both are jobs in `.github/workflows/ai.yml`, using `openai/codex-action`.

**Deploy Workflow**
- Trigger: the `deploy` action dispatches `.github/workflows/deploy.yml` via `workflow_dispatch`
- Use case: "deploy mmps" or "ship it to production"

When the chatbot recognizes these requests, it uses the GitHub tool to add the appropriate label, triggering the automation:

```typescript
// For PR review request
await addLabels(prNumber, ['review']);

// For issue implementation request
await addLabels(issueNumber, ['implement']);
```

## Next Steps

- [Contributing Guide](/development/contributing)
- [Testing Guide](/development/testing)
