import axios from 'axios';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { getErrorMessage, Logger } from '@core/utils';
import { DEFAULT_ANIMATION_MINUTES, DEFAULT_VIEW, FRAME_DELAY_MS, IMS_BASE_URL, IMS_RADAR_METADATA_ENDPOINT, IMS_USER_AGENT, LAST_FRAME_DELAY_MS, RADAR_BOUNDS } from './constants';
import { selectRadarFrames } from './frames';
import { createLabelOverlay, createMarkerOverlay, createProgressOverlay, createRadarOverlay, getBaseMap } from './map-utils';
import type { GeneratedRadarImage, ImsRadarResponse, RadarFrame, RadarSource, RadarView, RainRadarAnimation, RainRadarOptions } from './types';

const logger = new Logger('rain-radar');

async function fetchRadarMetadata(): Promise<ImsRadarResponse> {
  const res = await axios.get<ImsRadarResponse>(`${IMS_BASE_URL}${IMS_RADAR_METADATA_ENDPOINT}`, {
    timeout: 15_000,
    headers: { 'User-Agent': IMS_USER_AGENT, Accept: 'application/json' },
  });
  return res.data;
}

type DownloadedFrame = {
  readonly frame: RadarFrame;
  readonly image: Buffer | null; // null when the frame's status says there is no radar image to draw
};

// Frames that fail to download are dropped, because drawing them without rain would look like clear skies.
export async function downloadRadarFrames(frames: ReadonlyArray<RadarFrame>): Promise<DownloadedFrame[]> {
  const downloaded: DownloadedFrame[] = [];
  for (const frame of frames) {
    if (frame.status !== 0) {
      downloaded.push({ frame, image: null });
      continue;
    }
    try {
      const res = await axios.get<ArrayBuffer>(frame.url, { responseType: 'arraybuffer', timeout: 15_000, headers: { 'User-Agent': IMS_USER_AGENT } });
      downloaded.push({ frame, image: Buffer.from(res.data) });
    } catch (err) {
      logger.warn(`Failed to download radar frame ${frame.url}: ${getErrorMessage(err)}`);
    }
  }
  if (!downloaded.length) {
    throw new Error('Failed to download any radar frame from IMS');
  }
  return downloaded;
}

function formatFrameLabel(time: string): string {
  // "2026-09-26 15:10:00" -> "15:10 · 26/09"
  const [date, clock] = time.split(' ');
  const [, month, day] = date.split('-');
  return `${clock.slice(0, 5)} · ${day}/${month}`;
}

async function renderFrame({ frame, image }: DownloadedFrame, index: number, total: number, source: RadarSource, view: RadarView, options: RainRadarOptions): Promise<Buffer> {
  const [baseMap, label] = await Promise.all([getBaseMap(view), createLabelOverlay(formatFrameLabel(frame.time), view)]);
  const radar = image ? await createRadarOverlay(image, RADAR_BOUNDS[source], view) : null;
  const marker = options.marker ? createMarkerOverlay(options.marker, view) : null;
  const overlays = [radar, marker, label, total > 1 ? createProgressOverlay(index, total, view) : null].filter((overlay) => overlay !== null);

  return sharp(baseMap).composite(overlays).png().toBuffer();
}

export async function generateRainRadarAnimation(options: RainRadarOptions = {}): Promise<RainRadarAnimation> {
  const view = options.view ?? DEFAULT_VIEW;
  const { source, frames: selectedFrames } = selectRadarFrames(await fetchRadarMetadata(), options.minutes ?? DEFAULT_ANIMATION_MINUTES);
  const frames = await downloadRadarFrames(selectedFrames);
  const latest = frames.at(-1)?.frame;
  if (!latest) throw new Error('No radar frames available');
  logger.log(`Rendering ${frames.length} ${source} radar frames up to ${latest.time}`);

  const rendered: Buffer[] = [];
  for (const [index, frame] of frames.entries()) {
    rendered.push(await renderFrame(frame, index, frames.length, source, view, options));
  }

  const delay = rendered.map((_, index) => (index === rendered.length - 1 ? LAST_FRAME_DELAY_MS : FRAME_DELAY_MS));
  const gif = await sharp(rendered, { join: { animated: true } })
    .gif({ delay, loop: 0 })
    .toBuffer();

  return { gif, latestFrame: rendered[rendered.length - 1], source, latestTime: latest.time, latestStatus: latest.status, frameCount: frames.length };
}

export async function generateRainRadarImage(options: Omit<RainRadarOptions, 'minutes'> = {}): Promise<GeneratedRadarImage> {
  const radar = await generateRainRadarAnimation({ ...options, minutes: 0 });

  const assetsDir = path.resolve(process.cwd(), 'assets', 'radar');
  fs.mkdirSync(assetsDir, { recursive: true });
  const outputPath = path.join(assetsDir, `ims_radar_${Date.now()}.png`);
  fs.writeFileSync(outputPath, radar.latestFrame);

  logger.log(`IMS radar image saved to: ${outputPath}`);
  return { path: outputPath, time: radar.latestTime };
}
