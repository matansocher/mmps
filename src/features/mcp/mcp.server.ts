import type { StructuredTool } from '@langchain/core/tools';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { ZodObject, ZodRawShape } from 'zod';
import { getErrorMessage } from '@core/utils';
import { calendarTool, reminderTool } from '@shared/ai/tools';
import { upcomingBirthdaysTool, weeklyUsageTool } from './tools';

// The chatbot's calendar description promises an auto-sent agenda image, which MCP clients don't get
const CALENDAR_MCP_NOTE = '\n\nNote: in this context no agenda image is sent, so include the relevant events in your reply.';

const MCP_TOOLS: readonly { readonly tool: StructuredTool; readonly extraDescription?: string }[] = [
  { tool: calendarTool, extraDescription: CALENDAR_MCP_NOTE },
  { tool: reminderTool },
  { tool: upcomingBirthdaysTool },
  { tool: weeklyUsageTool },
];

function toText(result: unknown): string {
  return typeof result === 'string' ? result : JSON.stringify(result);
}

export function createMcpServer(): McpServer {
  const server = new McpServer({ name: 'mmps', version: '1.0.0' });

  MCP_TOOLS.forEach(({ tool, extraDescription = '' }) => {
    const { shape } = tool.schema as ZodObject<ZodRawShape>;
    server.registerTool(tool.name, { description: tool.description + extraDescription, inputSchema: shape }, async (args): Promise<CallToolResult> => {
      try {
        const result = await tool.invoke(args);
        return { content: [{ type: 'text', text: toText(result) }] };
      } catch (err) {
        return { content: [{ type: 'text', text: getErrorMessage(err) }], isError: true };
      }
    });
  });

  return server;
}
