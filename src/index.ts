import axios from 'axios';
// Loads .env before our own modules below, which read env vars while they load.
import 'dotenv/config';
import express, { Request, Response } from 'express';
import { env } from 'node:process';
import sharp from 'sharp';
import { isProd } from '@core/config';
import { closeMongoConnections } from '@core/mongo';
import { registerSwaggerRoutes } from '@core/openapi';
import { closeRedisConnection } from '@core/services';
import { stopTelemetry } from '@core/telemetry';
import { getErrorMessage, gracefulShutdown, Logger } from '@core/utils';
import { BOT_CONFIG as chatbotConfig, initChatbot, stopChatbotJobs, stopWhatsAppCollector } from '@features/chatbot';
import { BOT_CONFIG as chilliConfig, initChilli } from '@features/chilli';
import { initClaims } from '@features/claims';
import { BOT_CONFIG as coachConfig, initCoach } from '@features/coach';
import { initLearner, BOT_CONFIG as learnerConfig } from '@features/learner';
import { initMcp } from '@features/mcp';
import { registerPortfolioApiRoutes } from '@features/portfolio';
import { initRail, BOT_CONFIG as railConfig } from '@features/rail';
import { initSavings } from '@features/savings';
import { initStickers } from '@features/stickers';
import { initWolt, BOT_CONFIG as woltConfig } from '@features/wolt';
import { initWorldly, BOT_CONFIG as worldlyConfig } from '@features/worldly';
import { initZika } from '@features/zika';
import { stopAllTelegramBots } from '@services/telegram';

axios.defaults.timeout = 30_000; // bound all outbound HTTP calls
sharp.cache(false); // images are one-off renders; libvips' operation cache only holds memory the dyno can't spare

async function main() {
  const app = express();
  const port = env.PORT || 3000;
  const logger = new Logger('bootstrap');

  // Behind the platform's single reverse proxy (Procfile web dyno): trust one
  // hop so req.ip reflects the real client for rate limiting, without trusting
  // arbitrary client-supplied X-Forwarded-For headers.
  app.set('trust proxy', 1);

  // Registered before the global JSON parser so the webhook keeps the raw body for signature validation.
  try {
    await initStickers(app);
  } catch (err) {
    logger.error(`Failed to init stickers webhook: ${getErrorMessage(err)}`);
  }

  app.use(express.json());

  app.get('/', (_req: Request, res: Response) => {
    res.json({ success: true });
  });

  // Collects components that were expected to serve but failed to initialize,
  // so a degraded process (live but not fully functioning) is logged as an
  // error for Grafana alerting instead of silently passing as healthy.
  const failedComponents: string[] = [];

  try {
    await initSavings(app);
  } catch (err) {
    failedComponents.push('savings');
    logger.error(`Failed to init savings app: ${getErrorMessage(err)}`);
  }

  try {
    initZika(app);
  } catch (err) {
    failedComponents.push('zika');
    logger.error(`Failed to init zika app: ${getErrorMessage(err)}`);
  }

  try {
    initClaims(app);
  } catch (err) {
    failedComponents.push('claims');
    logger.error(`Failed to init claims app: ${getErrorMessage(err)}`);
  }

  try {
    await initMcp(app);
  } catch (err) {
    failedComponents.push('mcp');
    logger.error(`Failed to init MCP server: ${getErrorMessage(err)}`);
  }

  registerPortfolioApiRoutes(app);

  registerSwaggerRoutes(app);

  const shouldInitBot = (config: { id: string }) => isProd || env.LOCAL_ACTIVE_BOT_ID === config.id;
  const initBot = async (config: { id: string }, init: () => Promise<void>): Promise<void> => {
    if (!shouldInitBot(config)) return;
    try {
      await init();
    } catch (err) {
      failedComponents.push(config.id);
      logger.error(`Failed to init bot '${config.id}': ${getErrorMessage(err)}`);
    }
  };

  await initBot(chatbotConfig, () => initChatbot(app));
  await initBot(chilliConfig, () => initChilli());
  await initBot(coachConfig, () => initCoach(app));
  await initBot(woltConfig, () => initWolt());
  await initBot(worldlyConfig, () => initWorldly(app));
  await initBot(learnerConfig, () => initLearner(app));
  await initBot(railConfig, () => initRail());

  if (failedComponents.length) {
    logger.error(`Startup completed with unavailable components: ${failedComponents.join(', ')}`);
  }

  logger.log(`NODE_VERSION: ${process.versions.node}`);
  const server = app.listen(port, () => {
    logger.log(`Server is running on http://localhost:${port}/`);
  });

  const closeHttpServer = () => new Promise<void>((resolve) => server.close(() => resolve()));
  gracefulShutdown(closeHttpServer, stopWhatsAppCollector, stopChatbotJobs, stopAllTelegramBots, closeMongoConnections, closeRedisConnection);
}

main().catch((err) => {
  new Logger('bootstrap').error(`Fatal error during startup: ${getErrorMessage(err)}`);
  void stopTelemetry().finally(() => process.exit(1));
});
