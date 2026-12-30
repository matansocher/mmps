import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import path from 'node:path';
import { env } from 'node:process';
import { MY_USER_ID } from '@core/config';
import { getErrorMessage, Logger } from '@core/utils';
import { createTelegramMiniAppAuthMiddleware } from '@shared/telegram-mini-app-auth';
import { getOrCreateWrappedStory } from './wrapped.service';

const logger = new Logger('chatbot:wrapped');

const authMiddleware = createTelegramMiniAppAuthMiddleware<number>({
  devHeader: 'X-Wrapped-Dev-User',
  defaultDevUserId: MY_USER_ID || undefined,
  botTokenName: 'CHATBOT_TELEGRAM_BOT_TOKEN',
  getBotToken: () => env.CHATBOT_TELEGRAM_BOT_TOKEN,
  loggerName: 'chatbot:wrapped:auth',
  mapUser: ({ telegramUserId }) => telegramUserId,
  assignUser: (req, telegramUserId) => {
    (req as Request & { wrappedUserId?: number }).wrappedUserId = telegramUserId;
  },
});

function requireOwner(req: Request, res: Response, next: NextFunction): void {
  if ((req as Request & { wrappedUserId?: number }).wrappedUserId !== MY_USER_ID) {
    res.status(403).json({ error: 'forbidden' });
    return;
  }
  next();
}

export function registerWrappedRoutes(app: Express): void {
  app.get('/api/wrapped', authMiddleware, requireOwner, async (_req: Request, res: Response) => {
    try {
      res.set('Cache-Control', 'no-store').json(await getOrCreateWrappedStory());
    } catch (err) {
      logger.error(`Failed to load the yearly wrapped: ${getErrorMessage(err)}`);
      res.status(500).json({ error: 'wrapped_failed' });
    }
  });

  const spaDist = path.resolve('apps/wrapped-web/dist');
  app.use('/wrapped', express.static(spaDist));
}
