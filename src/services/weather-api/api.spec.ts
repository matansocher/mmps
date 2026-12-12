import axios from 'axios';
import { getCurrentWeather, getForecastWeather, getHourlyForecast, getWeatherForecastHours } from './api';

vi.mock('axios');

const location = { name: 'Haifa', country: 'Israel', lat: 32.8, lon: 34.9 };
const hour = {
  time: '2025-01-01 09:00',
  time_epoch: 1735714800,
  temp_c: 14.6,
  feelslike_c: 13.2,
  condition: { text: 'Cloudy', code: 1006 },
  humidity: 60,
  wind_kph: 12,
  chance_of_rain: 40,
  will_it_rain: 1,
};
const day = { avgtemp_c: 15.5, mintemp_c: 10.4, maxtemp_c: 19.6, condition: { text: 'Cloudy', code: 1006 }, avghumidity: 55, maxwind_kph: 20, daily_chance_of_rain: 70 };

function mockForecast(forecastday: unknown[]) {
  vi.mocked(axios.get).mockResolvedValue({ data: { location, forecast: { forecastday } } });
}

describe('weather-api', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2025-01-01T06:00:00Z'), toFake: ['Date'] });
    vi.stubEnv('WEATHERAPI_KEY', 'test');
    vi.mocked(axios.get).mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('should map current weather', async () => {
    vi.mocked(axios.get).mockResolvedValue({
      data: { location, current: { temp_c: 14.6, feelslike_c: 13.2, condition: { text: 'Cloudy', code: 1006 }, humidity: 60, wind_kph: 12 } },
    });

    expect(await getCurrentWeather('Haifa')).toEqual({
      location: 'Haifa, Israel',
      coords: { lat: 32.8, lon: 34.9 },
      temperature: 15,
      feelsLike: 13,
      condition: 'Cloudy',
      conditionCode: 1006,
      humidity: 60,
      windSpeed: 12,
      chanceOfRain: 0,
      date: '2025-01-01T06:00:00.000Z',
    });
  });

  it('should map the hourly forecast of the requested day', async () => {
    mockForecast([
      { date: '2025-01-01', hour: [] },
      { date: '2025-01-02', hour: [{ ...hour, time: '2025-01-02 09:00' }] },
    ]);

    const forecast = await getHourlyForecast('Haifa', 1);

    expect(vi.mocked(axios.get).mock.calls[0][1]?.params).toMatchObject({ q: 'Haifa', days: 2 });
    expect(forecast.date).toEqual('2025-01-02');
    expect(forecast.hourly).toEqual([
      { time: '2025-01-02 09:00', hour: 9, temperature: 15, feelsLike: 13, condition: 'Cloudy', conditionCode: 1006, humidity: 60, windSpeed: 12, chanceOfRain: 40, willItRain: true },
    ]);
  });

  it('should map timed forecast hours and keep a missing rain chance as null', async () => {
    mockForecast([{ hour: [hour] }, { hour: [{ ...hour, chance_of_rain: undefined }] }]);

    expect(await getWeatherForecastHours('Haifa')).toEqual([
      { timestamp: 1735714800000, time: '09:00', temperature: 15, chanceOfRain: 40 },
      { timestamp: 1735714800000, time: '09:00', temperature: 15, chanceOfRain: null },
    ]);
  });

  it('should map a daily forecast', async () => {
    mockForecast([{ date: '2025-01-03', day }]);

    expect(await getForecastWeather('Haifa', '2025-01-03T00:00:00Z')).toMatchObject({ date: '2025-01-03', temperature: 16, temperatureMin: 10, temperatureMax: 20, windSpeed: 20, chanceOfRain: 70 });
  });

  it('should throw when the response does not include the requested day', async () => {
    mockForecast([{ date: '2025-01-01', day, hour: [] }]);

    await expect(getHourlyForecast('Haifa', 1)).rejects.toThrow('Forecast not available for 2025-01-02');
    await expect(getForecastWeather('Haifa', '2025-01-03')).rejects.toThrow('Forecast not available for 2025-01-03');
  });

  test.each([
    { date: '2024-12-31', message: 'today or in the future' },
    { date: '2025-01-16', message: 'up to 14 days' },
  ])('should reject $date without calling the API', async ({ date, message }) => {
    await expect(getForecastWeather('Haifa', date)).rejects.toThrow(message);
    expect(axios.get).not.toHaveBeenCalled();
  });
});
