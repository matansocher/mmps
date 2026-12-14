import express, { type Express } from 'express';
import path from 'node:path';
import { createMongoConnection } from '@core/mongo';
import { Logger } from '@core/utils';
import { provideTelegramBot } from '@services/telegram';
import { registerLearnerApiRoutes } from './api';
import { LEARNER_DB_NAME } from './constants';
import { ensurePracticeAttemptIndexes, ensurePracticeStatsIndexes } from './mongo';
import { BOT_CONFIG } from './learner.config';
import { LearnerController } from './learner.controller';
import { PracticeService, registerPracticeApiRoutes } from './practice';

const logger = new Logger('learner:init');

export async function initLearner(app: Express): Promise<void> {
  await createMongoConnection(LEARNER_DB_NAME);
  await Promise.all([ensurePracticeAttemptIndexes(), ensurePracticeStatsIndexes()]).catch((err) => logger.error(`Failed to ensure indexes: ${err}`));

  const bot = provideTelegramBot(BOT_CONFIG);
  const controller = new LearnerController(bot);
  controller.init();

  registerLearnerApiRoutes(app);
  registerPracticeApiRoutes(app, new PracticeService());

  const spaDist = path.resolve('apps/learner-web/dist');
  app.use('/learner', express.static(spaDist));
  app.get('/learner/*splat', (_req, res) => {
    res.sendFile(path.join(spaDist, 'index.html'));
  });
  logger.log(`Learner SPA served from ${spaDist} at /learner/*`);
}
