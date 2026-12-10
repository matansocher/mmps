import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Express, Request, Response } from 'express';
import { env } from 'node:process';
import { createMongoConnection } from '@core/mongo';
import { getErrorMessage, Logger } from '@core/utils';
import { DB_NAME as REMINDERS_DB_NAME } from '@shared/reminders';
import { requireMcpApiKey } from './mcp-auth';
import { createMcpServer } from './mcp.server';

const logger = new Logger('mcp:init');

const MCP_PATH = '/mcp';

const METHOD_NOT_ALLOWED = { jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null };

// Stateless Streamable HTTP: a fresh server + transport per request, so no session store is needed
async function handleMcpRequest(req: Request, res: Response): Promise<void> {
  const server = createMcpServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => {
    transport.close();
    server.close();
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    logger.error(`Failed to handle MCP request: ${getErrorMessage(err)}`);
    if (!res.headersSent) {
      res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
    }
  }
}

export async function initMcp(app: Express): Promise<void> {
  const apiKey = env.MCP_API_KEY;
  if (!apiKey) {
    logger.warn('MCP_API_KEY is not set, MCP server is disabled');
    return;
  }

  await createMongoConnection(REMINDERS_DB_NAME);

  const auth = requireMcpApiKey(apiKey);
  app.post(MCP_PATH, auth, handleMcpRequest);
  app.get(MCP_PATH, auth, (_req, res) => res.status(405).json(METHOD_NOT_ALLOWED));
  app.delete(MCP_PATH, auth, (_req, res) => res.status(405).json(METHOD_NOT_ALLOWED));
  logger.log(`MCP server served at ${MCP_PATH}`);
}
