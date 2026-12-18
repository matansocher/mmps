import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { createMcpServer } from './mcp.server';

async function listTools(): Promise<Tool[]> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '1.0.0' });
  await Promise.all([createMcpServer().connect(serverTransport), client.connect(clientTransport)]);
  const { tools } = await client.listTools();
  await client.close();
  return tools;
}

describe('createMcpServer()', () => {
  test('should expose the MCP tools', async () => {
    const tools = await listTools();
    expect(tools.map(({ name }) => name)).toEqual(['calendar', 'smart_reminders', 'memory', 'exercise_tracker', 'exercise_analytics', 'upcoming_birthdays', 'weekly_ai_usage']);
  });

  test.each([
    { name: 'calendar', note: 'no agenda image is sent' },
    { name: 'memory', note: 'stored facts are not in your prompt' },
  ])('should add the MCP note to the $name description', async ({ name, note }) => {
    const tools = await listTools();
    expect(tools.find((tool) => tool.name === name)?.description).toContain(note);
  });
});
