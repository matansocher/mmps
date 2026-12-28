import { promises as fs } from 'fs';
import type { Bot } from 'grammy';
import path from 'path';
import { getErrorMessage, Logger } from '@core/utils';
import { isTransientStatus, retryTransient, TransientError } from '@services/http-retry';

const logger = new Logger('telegram-download');

const DOWNLOAD_TIMEOUT_MS = 60_000; // Per attempt
const MAX_RETRIES = 1;

export async function downloadFile(bot: Bot, fileId: string, destDir: string): Promise<string> {
  const file = await bot.api.getFile(fileId);
  if (!file.file_path) throw new Error(`Telegram returned no path for file ${fileId}`);
  const fileUrl = `https://api.telegram.org/file/bot${bot.token}/${file.file_path}`;
  const buffer = await retryTransient(
    async () => {
      const response = await fetch(fileUrl, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
      if (!response.ok) {
        const message = `Failed to download file ${fileId}: ${response.status} ${response.statusText}`;
        throw isTransientStatus(response.status) ? new TransientError(message, response.headers.get('retry-after')) : new Error(message);
      }
      return Buffer.from(await response.arrayBuffer());
    },
    { maxRetries: MAX_RETRIES, onRetry: (error, _retry, delayMs) => logger.warn(`Download failed (${getErrorMessage(error)}), retrying in ${delayMs}ms`) },
  );
  const destPath = path.join(destDir, path.basename(file.file_path));
  await fs.writeFile(destPath, buffer);
  return destPath;
}
