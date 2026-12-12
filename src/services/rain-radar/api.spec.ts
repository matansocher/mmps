import axios from 'axios';
import { downloadRadarFrames } from './api';
import type { RadarFrame } from './types';

vi.mock('axios');

const frame = (time: string, status: RadarFrame['status'] = 0): RadarFrame => ({ time, status, url: `https://example.com/${time}.png` });

describe('downloadRadarFrames()', () => {
  beforeEach(() => {
    vi.mocked(axios.get).mockReset();
  });

  it('should drop frames that fail to download and keep frames the radar marked as empty', async () => {
    vi.mocked(axios.get)
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({ data: Buffer.from('png') });

    const frames = await downloadRadarFrames([frame('1'), frame('2'), frame('3', 1)]);

    expect(frames).toEqual([
      { frame: frame('2'), image: Buffer.from('png') },
      { frame: frame('3', 1), image: null },
    ]);
  });

  it('should throw when no frame could be downloaded', async () => {
    vi.mocked(axios.get).mockRejectedValue(new Error('timeout'));

    await expect(downloadRadarFrames([frame('1'), frame('2')])).rejects.toThrow('Failed to download any radar frame');
  });
});
