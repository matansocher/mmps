import type { NextFunction, Request, Response } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

export function isValidMcpApiKey(header: string | undefined, apiKey: string): boolean {
  const [scheme, token] = (header ?? '').split(' ');
  if (scheme !== 'Bearer' || !token) return false;
  return timingSafeEqual(digest(token), digest(apiKey));
}

export function requireMcpApiKey(apiKey: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!isValidMcpApiKey(req.headers.authorization, apiKey)) {
      res.status(401).json({ jsonrpc: '2.0', error: { code: -32001, message: 'Unauthorized' }, id: null });
      return;
    }
    next();
  };
}
