import { exit } from 'node:process';
import { stopTelemetry } from '@core/telemetry';
import { getErrorMessage } from '@core/utils';
import { Logger } from './logger';

let shuttingDown = false;
let exiting = false;
const HARD_TIMEOUT_MS = 10_000;

// Telemetry stops last, so the logs above (including the crash error) reach Grafana before the process exits.
const exitAfterFlush = (exitCode: number): void => {
  if (exiting) return; // the hard timeout and a late close() must not both exit
  exiting = true;
  void stopTelemetry().finally(() => exit(exitCode));
};

const shutdown = (logger: Logger, reason: string, err: unknown, close: () => Promise<void>, exitCode: number) => {
  if (shuttingDown) return;
  shuttingDown = true;
  if (exitCode === 0) {
    logger.log(`Shutting down gracefully on '${reason}'`);
  } else {
    logger.error(`Unhandled failure by '${reason}'! ${getErrorMessage(err)}`);
  }

  const timer = setTimeout(() => {
    logger.error(`Hard-exiting after timeout by '${reason}'!`);
    exitAfterFlush(1);
  }, HARD_TIMEOUT_MS);
  timer.unref();

  close().finally(() => {
    clearTimeout(timer);
    exitAfterFlush(exitCode);
  });
};

export function gracefulShutdown(...closes: (() => Promise<unknown> | unknown)[]): void {
  const logger = new Logger('core:graceful-shutdown');
  const close = async () => {
    for (const fn of closes) {
      try {
        await fn();
      } catch (err) {
        logger.error(`An error occurred during graceful shutdown! ${getErrorMessage(err)}`);
      }
    }
  };

  process
    .once('uncaughtException', (e) => shutdown(logger, 'uncaughtException', e, close, 1))
    .once('unhandledRejection', (r) => shutdown(logger, 'unhandledRejection', r, close, 1))
    .once('SIGTERM', () => shutdown(logger, 'SIGTERM', null, close, 0))
    .once('SIGINT', () => shutdown(logger, 'SIGINT', null, close, 0));
}
