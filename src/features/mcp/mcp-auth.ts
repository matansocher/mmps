import type { NextFunction, Request, Response } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

// Accepts "Authorization: Bearer <key>", "Authorization: <key>" or "x-api-key: <key>", since MCP clients send the key differently
export function extractMcpApiKey(authorization: string | undefined, xApiKey: string | undefined): string | undefined {
  if (xApiKey) return xApiKey.trim();
  if (!authorization) return undefined;
  const value = authorization.trim();
  return /^bearer\s+/i.test(value) ? value.replace(/^bearer\s+/i, '').trim() : value;
}

export function isValidMcpApiKey(token: string | undefined, apiKey: string): boolean {
  if (!token) return false;
  return timingSafeEqual(digest(token), digest(apiKey));
}

export function requireMcpApiKey(apiKey: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const xApiKey = req.headers['x-api-key'];
    const token = extractMcpApiKey(req.headers.authorization, Array.isArray(xApiKey) ? xApiKey[0] : xApiKey);
    if (!isValidMcpApiKey(token, apiKey)) {
      res.status(401).json({ jsonrpc: '2.0', error: { code: -32001, message: 'Unauthorized' }, id: null });
      return;
    }
    next();
  };
}
