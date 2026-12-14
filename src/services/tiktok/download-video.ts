import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { LOCAL_FILES_PATH } from '@core/config';
import { fetchPublicUrl, getErrorMessage, Logger } from '@core/utils';
import { getVideoDownloadUrl } from './api';

const logger = new Logger('tiktok:download-video');

const DEFAULT_MAX_BYTES = 49_000_000;
const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_MAX_REDIRECTS = 5;
// A real TikTok mp4 is far larger than this. A download that yields fewer bytes (a 0-byte body,
// or a resolver that 200s with an empty/placeholder response) would otherwise be sent as a broken
// empty video, so we treat it as a failure and let the caller fall back to a link.
const MIN_VIABLE_BYTES = 1024;

export type DownloadTikTokVideoOptions = {
  readonly maxBytes?: number;
  readonly timeoutMs?: number;
  readonly maxRedirects?: number;
  readonly destDir?: string;
};

export type DownloadedVideo = {
  readonly path: string;
  readonly bytes: number;
};

// Streams the response body to disk, aborting the moment the byte cap is exceeded so a
// missing or lying Content-Length can't push an unbounded amount of data into memory or disk.
async function streamToFile(response: Response, filePath: string, maxBytes: number): Promise<number> {
  if (!response.body) {
    throw new Error('download response has no body');
  }
  const handle = await fs.open(filePath, 'w');
  let bytes = 0;
  try {
    const nodeStream = Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]);
    for await (const chunk of nodeStream) {
      const buffer = chunk as Buffer;
      bytes += buffer.length;
      if (bytes > maxBytes) {
        nodeStream.destroy();
        throw new Error(`video exceeds byte cap of ${maxBytes} bytes`);
      }
      await handle.write(buffer);
    }
  } finally {
    await handle.close();
  }
  return bytes;
}

// Resolves a fresh mp4 URL for a TikTok video and downloads it to a temp file under
// LOCAL_FILES_PATH with an SSRF guard, a hard byte cap enforced on the actual stream, and a
// wall-clock timeout. Throws (after cleaning up any partial file) on oversized/unavailable/
// invalid input so the caller can fall back to a link-only delivery.
export async function downloadTikTokVideo(sourceUrl: string, opts: DownloadTikTokVideoOptions = {}): Promise<DownloadedVideo> {
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRedirects = opts.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const destDir = opts.destDir ?? LOCAL_FILES_PATH;

  const downloadUrl = await getVideoDownloadUrl(sourceUrl);

  await fs.mkdir(destDir, { recursive: true });
  const filePath = path.join(destDir, `tiktok-${Date.now()}-${randomUUID()}.mp4`);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchPublicUrl(downloadUrl, { signal: controller.signal, maxRedirects });
    if (!response.ok) {
      throw new Error(`download request failed: HTTP ${response.status}`);
    }

    const contentLength = Number(response.headers.get('content-length'));
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      throw new Error(`video Content-Length ${contentLength} exceeds byte cap of ${maxBytes} bytes`);
    }

    const bytes = await streamToFile(response, filePath, maxBytes);
    if (bytes < MIN_VIABLE_BYTES) {
      throw new Error(`download produced only ${bytes} bytes (< ${MIN_VIABLE_BYTES} min), treating as unavailable`);
    }
    return { path: filePath, bytes };
  } catch (err) {
    await fs.unlink(filePath).catch(() => undefined);
    logger.warn(`Failed to download TikTok video ${sourceUrl}: ${getErrorMessage(err)}`);
    throw err instanceof Error ? err : new Error(getErrorMessage(err));
  } finally {
    clearTimeout(timeout);
  }
}
