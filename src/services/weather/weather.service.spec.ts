import axios from 'axios';
import { getUpcomingWeatherHours } from './weather.service';

vi.mock('axios', () => ({ default: { get: vi.fn() } }));

describe('getUpcomingWeatherHours()', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('WEATHERAPI_KEY', 'test-key');
  });

  afterEach(() => vi.unstubAllEnvs());

  test('should select the next 12 IMS hours across local midnight in chronological order', async () => {
    const entry = (forecast_time: string) => ({ forecast_time, temperature: '16', rain_chance: '20' });
    vi.mocked(axios.get).mockResolvedValueOnce({
      data: {
        data: {
          '2026-12-03': { hourly: { 22: entry('2026-12-03 22:00'), 23: entry('2026-12-03 23:00') } },
          '2026-12-04': {
            hourly: Object.fromEntries(Array.from({ length: 12 }, (_, hour) => [hour, entry(`2026-12-04 ${String(hour).padStart(2, '0')}:00`)])),
          },
        },
      },
    });

    const hours = await getUpcomingWeatherHours('Kfar Saba', new Date('2026-12-03T20:45:00Z'));
    expect(hours.map(({ time }) => time)).toEqual(['23:00', '00:00', '01:00', '02:00', '03:00', '04:00', '05:00', '06:00', '07:00', '08:00', '09:00', '10:00']);
    expect(axios.get).toHaveBeenCalledTimes(1);
  });

  test('should fall back to WeatherAPI and use its local labels and absolute timestamps', async () => {
    vi.mocked(axios.get)
      .mockRejectedValueOnce(new Error('IMS unavailable'))
      .mockResolvedValueOnce({
        data: {
          forecast: {
            forecastday: [
              {
                hour: [
                  { time: '2026-12-03 16:00', time_epoch: Date.parse('2026-12-03T21:00:00Z') / 1000, temp_c: 16, chance_of_rain: 0 },
                  { time: '2026-12-03 17:00', time_epoch: Date.parse('2026-12-03T22:00:00Z') / 1000, temp_c: 15 },
                ],
              },
            ],
          },
        },
      });

    expect(await getUpcomingWeatherHours('Kfar Saba', new Date('2026-12-03T20:45:00Z'))).toEqual([
      { time: '16:00', temperature: 16, chanceOfRain: 0 },
      { time: '17:00', temperature: 15, chanceOfRain: null },
    ]);
  });
});
