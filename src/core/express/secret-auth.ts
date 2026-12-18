import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { env } from 'node:process';

type SecretAuthOptions = {
  readonly secretEnvName: string;
  readonly notConfiguredError: string;
};

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

function extractToken(req: Request): string | null {
  const authHeader = req.header('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.slice('Bearer '.length).trim();
  }
  const apiKey = req.header('x-api-key');
  return apiKey ? apiKey.trim() : null;
}

// Accepts the secret as "Authorization: Bearer <secret>" or "x-api-key: <secret>". The env var is read per request.
export function createSecretAuthMiddleware({ secretEnvName, notConfiguredError }: SecretAuthOptions): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const secret = env[secretEnvName];
    if (!secret) {
      res.status(500).json({ success: false, error: notConfiguredError });
      return;
    }

    const token = extractToken(req);
    if (!token || !safeEqual(token, secret)) {
      res.status(401).json({ success: false, error: 'authentication_required' });
      return;
    }

    next();
  };
}
