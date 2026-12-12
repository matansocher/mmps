import { promises as fs } from 'fs';
import type { Bot } from 'grammy';
import path from 'path';

const DOWNLOAD_TIMEOUT_MS = 60_000;

export async function downloadFile(bot: Bot, fileId: string, destDir: string): Promise<string> {
  const file = await bot.api.getFile(fileId);
  if (!file.file_path) throw new Error(`Telegram returned no path for file ${fileId}`);
  const fileUrl = `https://api.telegram.org/file/bot${bot.token}/${file.file_path}`;
  const response = await fetch(fileUrl, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok) {
    throw new Error(`Failed to download file ${fileId}: ${response.status} ${response.statusText}`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  const destPath = path.join(destDir, path.basename(file.file_path));
  await fs.writeFile(destPath, buffer);
  return destPath;
}
