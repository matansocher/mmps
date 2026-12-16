import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
const hosts = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com']);

export function youtubeId(input: string) {
  const url = URL.parse(input.trim());
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port) return;
  let id: string | null | undefined;
  if (url.hostname === 'youtu.be') id = url.pathname.slice(1);
  else if (hosts.has(url.hostname)) {
    id = url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)\/?$/)?.[1];
  }
  return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : undefined;
}

export async function downloadYoutube(videoId: string, output: string, publish: (message: string) => void) {
  // Keep the newer Python required by yt-dlp separate from the offline worker.
  if (!existsSync('.venv/bin/uvx')) {
    publish('Setting up the YouTube importer');
    try {
      await run('.venv/bin/python', ['-m', 'pip', 'install', 'uv==0.13.16'], { timeout: 120_000 });
    } catch (error) {
      throw new Error('Could not install the link importer. Check your connection or import a file.', { cause: error });
    }
  }
  publish('Loading audio from YouTube');
  let stdout: string;
  try {
    const result = await run(
      '.venv/bin/uvx',
      [
        '--python',
        '3.12',
        '--from',
        'yt-dlp[default]==2026.12.12',
        'yt-dlp',
        '--ignore-config',
        '--no-plugin-dirs',
        '--js-runtimes',
        'node',
        '--no-remote-components',
        '--no-cookies',
        '--no-cookies-from-browser',
        '--no-playlist',
        '--no-cache-dir',
        '--no-part',
        '--no-progress',
        '--no-simulate',
        '--socket-timeout',
        '15',
        '--retries',
        '1',
        '--max-filesize',
        '120M',
        '--match-filters',
        'duration >= 5 & duration <= 600 & !is_live',
        '--format',
        'bestaudio[ext=m4a][protocol=https]/bestaudio[ext=webm][protocol=https]',
        '--fixup',
        'never',
        '--output',
        output,
        '--print',
        'after_move:%(ext)s %(title)j',
        '--',
        `https://www.youtube.com/watch?v=${videoId}`,
      ],
      { timeout: 180_000 },
    );
    stdout = result.stdout.trim();
  } catch (error) {
    throw new Error('YouTube audio unavailable. Check the link or import a local file. Private and restricted videos are not supported.', { cause: error });
  }
  const match = /^(m4a|webm) (.+)$/.exec(stdout);
  if (!match || !existsSync(output) || (await stat(output)).size > 120 * 1024 ** 2) {
    throw new Error('Choose a recorded video between 5 seconds and 10 minutes with audio under 120 MB.');
  }
  return { title: String(JSON.parse(match[2])).trim().slice(0, 255) || videoId, format: match[1] === 'm4a' ? 'mov' : 'matroska' };
}
