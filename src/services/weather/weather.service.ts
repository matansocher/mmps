import { getErrorMessage, Logger } from '@core/utils';
import * as imsApi from '@services/ims';
import * as weatherApi from '@services/weather-api';
import type { CurrentWeather, DayForecast, HourlyWeather, TimedWeatherForecastHour, TomorrowForecast, WeatherForecastHour } from '@services/weather-api/types';

const logger = new Logger('weather');
const UPCOMING_HOURS = 12;
const HOUR_MS = 60 * 60 * 1000;

function selectUpcomingHours(samples: readonly TimedWeatherForecastHour[], now: Date): WeatherForecastHour[] {
  const start = now.getTime();
  const end = start + UPCOMING_HOURS * HOUR_MS;
  const upcoming = samples.filter(({ timestamp, temperature }) => timestamp > start && timestamp <= end && Number.isFinite(temperature));
  const unique = new Map(upcoming.map((sample) => [sample.timestamp, sample]));
  return [...unique.values()]
    .sort((a, b) => a.timestamp - b.timestamp)
    .slice(0, UPCOMING_HOURS)
    .map(({ time, temperature, chanceOfRain }) => ({
      time,
      temperature,
      chanceOfRain: chanceOfRain !== null && Number.isFinite(chanceOfRain) && chanceOfRain >= 0 && chanceOfRain <= 100 ? chanceOfRain : null,
    }));
}

export async function getUpcomingWeatherHours(location: string, now: Date = new Date()): Promise<readonly WeatherForecastHour[]> {
  const imsLocationId = imsApi.getImsLocationId(location);
  if (imsLocationId) {
    try {
      const hours = selectUpcomingHours(await imsApi.getWeatherForecastHours(imsLocationId), now);
      if (hours.length >= 2) return hours;
      logger.warn(`IMS returned fewer than two upcoming forecast hours for ${location}, falling back to WeatherAPI`);
    } catch (err) {
      logger.warn(`IMS upcoming forecast failed for ${location}: ${getErrorMessage(err)}, falling back to WeatherAPI`);
    }
  }
  const hours = selectUpcomingHours(await weatherApi.getWeatherForecastHours(location), now);
  if (hours.length < 2) throw new Error('Fewer than two upcoming forecast hours available');
  return hours;
}

export async function getCurrentWeather(location: string): Promise<CurrentWeather> {
  const imsLocationId = imsApi.getImsLocationId(location);

  if (imsLocationId) {
    try {
      logger.debug(`Using IMS for ${location} (ID: ${imsLocationId})`);
      return await imsApi.getCurrentWeather(imsLocationId);
    } catch (err) {
      logger.warn(`IMS failed for ${location}: ${getErrorMessage(err)}, falling back to WeatherAPI`);
    }
  }

  logger.debug(`Using WeatherAPI for ${location}`);
  return weatherApi.getCurrentWeather(location);
}

export async function getHourlyForecast(location: string, daysAhead: number = 0): Promise<TomorrowForecast> {
  const imsLocationId = imsApi.getImsLocationId(location);

  if (imsLocationId) {
    if (daysAhead > 4) {
      logger.debug(`IMS only supports 5-day forecast, using WeatherAPI for ${location} (${daysAhead} days ahead)`);
      return await weatherApi.getHourlyForecast(location, daysAhead);
    }

    try {
      logger.debug(`Using IMS for ${location} (ID: ${imsLocationId})`);
      return await imsApi.getHourlyForecast(imsLocationId, daysAhead);
    } catch (err) {
      logger.warn(`IMS failed for ${location}: ${getErrorMessage(err)}, falling back to WeatherAPI`);
    }
  }

  logger.debug(`Using WeatherAPI for ${location}`);
  return await weatherApi.getHourlyForecast(location, daysAhead);
}

export async function getTomorrowHourlyForecast(location: string): Promise<TomorrowForecast> {
  return getHourlyForecast(location, 1);
}

export async function getTodayHourlyForecast(location: string): Promise<TomorrowForecast> {
  return getHourlyForecast(location, 0);
}

export async function getSpecificHourWeather(location: string, hour: number): Promise<HourlyWeather | null> {
  const imsLocationId = imsApi.getImsLocationId(location);

  if (imsLocationId) {
    try {
      logger.debug(`Using IMS for ${location} (ID: ${imsLocationId})`);
      return await imsApi.getSpecificHourWeather(imsLocationId, hour);
    } catch (err) {
      logger.warn(`IMS failed for ${location}: ${getErrorMessage(err)}, falling back to WeatherAPI`);
    }
  }

  logger.debug(`Using WeatherAPI for ${location}`);
  return await weatherApi.getSpecificHourWeather(location, hour);
}

export async function getForecastWeather(location: string, date: string): Promise<DayForecast> {
  const imsLocationId = imsApi.getImsLocationId(location);

  if (imsLocationId) {
    const targetDate = new Date(date);
    const now = new Date();
    const diffDays = Math.ceil((targetDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));

    if (diffDays > 4) {
      logger.debug(`IMS only supports 5-day forecast, using WeatherAPI for ${location} (${date})`);
      return await weatherApi.getForecastWeather(location, date);
    }

    try {
      logger.debug(`Using IMS for ${location} (ID: ${imsLocationId})`);
      return await imsApi.getForecastWeather(imsLocationId, date);
    } catch (err) {
      logger.warn(`IMS failed for ${location}: ${getErrorMessage(err)}, falling back to WeatherAPI`);
    }
  }

  logger.debug(`Using WeatherAPI for ${location}`);
  return await weatherApi.getForecastWeather(location, date);
}
