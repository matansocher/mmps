import type { Bot } from 'grammy';
import { MY_USER_ID } from '@core/config';
import { getResponse } from '@services/openai';
import type { CompetitionDetails } from '@services/scores-365';
import { sendImageWithCaption } from '@services/telegram';
import { getSubscription } from '@shared/coach';
import type { Subscription } from '@shared/coach';
import { generateMatchCardsImage, getSportsMatchesSummary } from '@shared/sports';
import type { ChatbotService } from '../chatbot.service';
import { footballUpdate } from './football-update';

vi.mock('@services/openai', () => ({ getResponse: vi.fn() }));
vi.mock('@services/telegram', () => ({ sendImageWithCaption: vi.fn(), sendShortenedMessage: vi.fn() }));
vi.mock('@shared/coach', async (importOriginal) => ({ ...(await importOriginal<typeof import('@shared/coach')>()), getSubscription: vi.fn() }));
vi.mock('@shared/sports', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@shared/sports')>()),
  getSportsMatchesSummary: vi.fn(),
  generateMatchCardsImage: vi.fn(),
}));

describe('footballUpdate()', () => {
  const bot = {} as Bot;
  const recordProactiveMessage = vi.fn<ChatbotService['recordProactiveMessage']>();
  const competition = { id: 1, name: 'Premier League' };
  const summary: CompetitionDetails[] = [
    {
      competition,
      matches: [
        {
          id: 1,
          startTime: '2026-12-05T18:30:00Z',
          statusText: 'טרם החל',
          gameTime: -1,
          venue: 'Emirates Stadium',
          stage: '',
          homeCompetitor: { id: 10, name: 'Arsenal', symbolicName: 'ARS', score: -1, color: '' },
          awayCompetitor: { id: 20, name: 'Chelsea', symbolicName: 'CHE', score: -1, color: '' },
          channel: '',
        },
      ],
    },
  ];

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-04T22:30:00Z'));
  });

  afterEach(() => vi.useRealTimers());

  it('uses the same match data for one caption request and the image, then records the sent text', async () => {
    vi.mocked(getSportsMatchesSummary).mockResolvedValue(summary);
    const caption = "⚽ Current status of today's matches: Arsenal host Chelsea at 20:30.";
    vi.mocked(getResponse).mockResolvedValue({ id: 'response', result: { caption } });
    vi.mocked(sendImageWithCaption).mockImplementation(async (_bot, _chatId, { image }) => {
      if (typeof image === 'function') await image();
    });

    await footballUpdate(bot, { recordProactiveMessage });

    expect(getSportsMatchesSummary).toHaveBeenCalledExactlyOnceWith('2026-12-05');
    expect(getResponse).toHaveBeenCalledTimes(1);
    const request = vi.mocked(getResponse).mock.calls[0][0];
    expect(request.store).toBe(false);
    const input = JSON.parse(request.input);
    expect(input).toMatchObject({ date: '2026-12-05', groups: [{ competition: 'Premier League', matches: [{ home: 'Arsenal', away: 'Chelsea', time: '20:30', status: 'scheduled' }] }] });
    expect(generateMatchCardsImage).toHaveBeenCalledExactlyOnceWith(input.groups, 'en');
    const message = `${caption}\n\n👉 [Coach Bot](https://t.me/mmps_football_coach_bot)`;
    expect(sendImageWithCaption).toHaveBeenCalledExactlyOnceWith(bot, MY_USER_ID, expect.objectContaining({ text: message, fileName: 'football-matches.png' }));
    expect(recordProactiveMessage).toHaveBeenCalledExactlyOnceWith(MY_USER_ID, message, 'football-update');
    expect(sendImageWithCaption).toHaveBeenCalledBefore(recordProactiveMessage);
  });

  it.each([{ details: null }, { details: [{ competition, matches: [] }] }])('skips the model and delivery when there are no matches (%j)', async ({ details }) => {
    vi.mocked(getSportsMatchesSummary).mockResolvedValue(details);

    await footballUpdate(bot, { recordProactiveMessage });

    expect(getResponse).not.toHaveBeenCalled();
    expect(sendImageWithCaption).not.toHaveBeenCalled();
    expect(recordProactiveMessage).not.toHaveBeenCalled();
  });

  it('skips the update when no followed league or team plays', async () => {
    vi.mocked(getSportsMatchesSummary).mockResolvedValue(summary);
    vi.mocked(getSubscription).mockResolvedValue({ chatId: MY_USER_ID, customLeagues: [], customTeams: [{ id: 30, name: 'Liverpool' }] } as unknown as Subscription);

    await footballUpdate(bot, { recordProactiveMessage });

    expect(getSubscription).toHaveBeenCalledExactlyOnceWith(MY_USER_ID);
    expect(sendImageWithCaption).not.toHaveBeenCalled();
  });

  describe('when the user hides results', () => {
    const [{ matches }] = summary;
    const finished: CompetitionDetails[] = [
      {
        competition,
        matches: [{ ...matches[0], statusText: 'הסתיים', homeCompetitor: { ...matches[0].homeCompetitor, score: 2 }, awayCompetitor: { ...matches[0].awayCompetitor, score: 1 } }],
      },
    ];

    beforeEach(() => {
      vi.mocked(getSubscription).mockResolvedValue({ chatId: MY_USER_ID, hideResults: true } as Subscription);
      vi.mocked(getResponse).mockResolvedValue({ id: 'response', result: { caption: 'Arsenal beat Chelsea 2-1 <wow>' } });
    });

    it('covers the image and the caption once there are results', async () => {
      vi.mocked(getSportsMatchesSummary).mockResolvedValue(finished);

      await footballUpdate(bot, { recordProactiveMessage });

      const options = vi.mocked(sendImageWithCaption).mock.calls[0][2];
      expect(options).toMatchObject({ hasSpoiler: true, parseMode: 'HTML' });
      expect(options.text).toContain('<tg-spoiler>Arsenal beat Chelsea 2-1 &lt;wow&gt;</tg-spoiler>');
      expect(options.text.replace(/<tg-spoiler>.*<\/tg-spoiler>/s, '')).not.toContain('2-1');
      expect(recordProactiveMessage.mock.calls[0][1]).toContain('hidden from the user');
    });

    it('sends the update openly while no match has a result', async () => {
      vi.mocked(getSportsMatchesSummary).mockResolvedValue(summary);

      await footballUpdate(bot, { recordProactiveMessage });

      expect(vi.mocked(sendImageWithCaption).mock.calls[0][2]).toMatchObject({ hasSpoiler: false, parseMode: 'Markdown' });
    });
  });

  it('does not record a football alert when delivery fails', async () => {
    vi.mocked(getSportsMatchesSummary).mockResolvedValue(summary);
    vi.mocked(getResponse).mockResolvedValue({ id: 'response', result: { caption: 'Arsenal host Chelsea.' } });
    vi.mocked(sendImageWithCaption).mockRejectedValue(new Error('Telegram unavailable'));

    await footballUpdate(bot, { recordProactiveMessage });

    expect(sendImageWithCaption).toHaveBeenCalledTimes(1);
    expect(recordProactiveMessage).not.toHaveBeenCalled();
  });
});
