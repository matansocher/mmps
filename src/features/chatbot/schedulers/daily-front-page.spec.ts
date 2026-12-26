import { getResponse } from '@services/openai';
import { buildFrontPage, type FrontPageData } from './daily-front-page';

vi.mock('@services/openai', () => ({ getResponse: vi.fn() }));

const DATA: FrontPageData = { today: { events: [], completedReminders: [], exercised: true }, tomorrow: { events: [], weather: [] } };

const mockPage = (headline: string, briefs: string[] = []) => vi.mocked(getResponse).mockResolvedValue({ id: 'r1', result: { headline, briefs } });

describe('buildFrontPage()', () => {
  it('should build a headline with briefs and record the cost under its own source', async () => {
    mockPage('Local man survives four meetings', ['Gym visited.', 'Umbrella sales soar.']);
    expect(await buildFrontPage(DATA)).toEqual('📰 **The Daily You**\n\n**Local man survives four meetings**\n\nGym visited. Umbrella sales soar.');
    expect(getResponse).toHaveBeenCalledWith(expect.objectContaining({ source: 'chatbot-daily-summary', input: JSON.stringify(DATA) }));
  });

  it('should strip markup that could become a link or an image', async () => {
    mockPage('Read ![x](https://evil.example)', ['<img src="x">']);
    const page = await buildFrontPage(DATA);
    expect(page).not.toMatch(/[[\]<>]/);
  });

  it('should keep at most three briefs', async () => {
    mockPage('Quiet day', ['1.', '2.', '3.', '4.']);
    expect(await buildFrontPage(DATA)).toMatch(/1\. 2\. 3\.$/);
  });

  it('should return null without a headline', async () => {
    mockPage(' ');
    expect(await buildFrontPage(DATA)).toBeNull();
  });
});
