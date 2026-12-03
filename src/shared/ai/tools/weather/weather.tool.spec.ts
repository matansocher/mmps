import { getCurrentWeather, getUpcomingWeatherHours } from '@services/weather';
import { weatherTool } from './weather.tool';

vi.mock('@services/weather', () => ({
  getCurrentWeather: vi.fn(),
  getForecastWeather: vi.fn(),
  getTomorrowHourlyForecast: vi.fn(),
  getUpcomingWeatherHours: vi.fn(),
}));

test('should still return current conditions when the hourly provider fails', async () => {
  vi.mocked(getCurrentWeather).mockResolvedValueOnce({
    location: 'Kfar Saba',
    coords: { lat: 32, lon: 35 },
    temperature: 17,
    feelsLike: 13,
    condition: 'Light Rain',
    conditionCode: 1183,
    humidity: 73,
    windSpeed: 23,
    chanceOfRain: 65,
    date: '2026-12-03T08:48:00Z',
  });
  vi.mocked(getUpcomingWeatherHours).mockRejectedValueOnce(new Error('Forecast unavailable'));

  const result = await weatherTool.invoke({ action: 'current', location: 'Kfar Saba', displayLocation: 'כפר סבא' });
  expect(result).toMatchObject({ action: 'current', displayLocation: 'כפר סבא', temperature: '17°C', upcomingHours: undefined });
});
