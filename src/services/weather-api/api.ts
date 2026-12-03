import axios from 'axios';
import { addDays, differenceInCalendarDays, parseISO } from 'date-fns';
import { formatInTimeZone } from 'date-fns-tz';
import { env } from 'node:process';
import { DEFAULT_TIMEZONE } from '@core/config';
import type { CurrentWeather, DayForecast, HourlyWeather, TimedWeatherForecastHour, TomorrowForecast } from './types';

const baseURL = 'https://api.weatherapi.com/v1';

function zonedDayKey(date: Date): string {
  return formatInTimeZone(date, DEFAULT_TIMEZONE, 'yyyy-MM-dd');
}

async function fetchForecast(location: string, days: number) {
  const apiKey = env.WEATHERAPI_KEY;
  if (!apiKey) {
    throw new Error('WeatherAPI key not configured');
  }

  const response = await axios.get(`${baseURL}/forecast.json`, {
    params: {
      key: apiKey,
      q: location,
      days,
      aqi: 'no',
      alerts: 'no',
    },
  });
  return response.data;
}

export async function getWeatherForecastHours(location: string): Promise<readonly TimedWeatherForecastHour[]> {
  const data = await fetchForecast(location, 2);
  type ForecastHour = { readonly time: string; readonly time_epoch: number; readonly temp_c: number; readonly chance_of_rain?: number };
  const days: readonly { readonly hour: readonly ForecastHour[] }[] = data.forecast.forecastday;
  return days.flatMap(({ hour }) =>
    hour.map((entry) => ({
      timestamp: entry.time_epoch * 1000,
      time: entry.time.slice(11, 16),
      temperature: Math.round(entry.temp_c),
      chanceOfRain: entry.chance_of_rain ?? null,
    })),
  );
}

export async function getHourlyForecast(location: string, daysAhead: number = 0): Promise<TomorrowForecast> {
  const targetDateStr = zonedDayKey(addDays(new Date(), daysAhead)); // Format: YYYY-MM-DD
  const data = await fetchForecast(location, Math.max(daysAhead + 1, 1));

  const dayForecast = data.forecast.forecastday.find((day: any) => day.date === targetDateStr);

  if (!dayForecast) {
    throw new Error(`Forecast not available for ${targetDateStr}`);
  }

  const hourlyForecast: HourlyWeather[] = dayForecast.hour.map((hour: any) => ({
    time: hour.time,
    hour: new Date(hour.time).getHours(),
    temperature: Math.round(hour.temp_c),
    feelsLike: Math.round(hour.feelslike_c),
    condition: hour.condition.text,
    conditionCode: hour.condition.code,
    humidity: hour.humidity,
    windSpeed: hour.wind_kph,
    chanceOfRain: hour.chance_of_rain,
    willItRain: hour.will_it_rain === 1,
  }));

  return {
    location: `${data.location.name}, ${data.location.country}`,
    coords: {
      lat: data.location.lat,
      lon: data.location.lon,
    },
    date: targetDateStr,
    hourly: hourlyForecast,
  };
}

export async function getTomorrowHourlyForecast(location: string): Promise<TomorrowForecast> {
  return getHourlyForecast(location, 1);
}

export async function getTodayHourlyForecast(location: string): Promise<TomorrowForecast> {
  return getHourlyForecast(location, 0);
}

export async function getSpecificHourWeather(location: string, hour: number): Promise<HourlyWeather | null> {
  const forecast = await getTomorrowHourlyForecast(location);
  return forecast.hourly.find((h) => h.hour === hour) || null;
}

export async function getCurrentWeather(location: string): Promise<CurrentWeather> {
  const apiKey = env.WEATHERAPI_KEY;
  if (!apiKey) {
    throw new Error('WeatherAPI key not configured');
  }

  const response = await axios.get(`${baseURL}/current.json`, {
    params: {
      key: apiKey,
      q: location,
      aqi: 'no',
    },
  });

  const data = response.data;

  return {
    location: `${data.location.name}, ${data.location.country}`,
    coords: {
      lat: data.location.lat,
      lon: data.location.lon,
    },
    temperature: Math.round(data.current.temp_c),
    feelsLike: Math.round(data.current.feelslike_c),
    condition: data.current.condition.text,
    conditionCode: data.current.condition.code,
    humidity: data.current.humidity,
    windSpeed: data.current.wind_kph,
    chanceOfRain: 0, // Current weather doesn't include forecast probability
    date: new Date().toISOString(),
  };
}

export async function getForecastWeather(location: string, date: string): Promise<DayForecast> {
  const apiKey = env.WEATHERAPI_KEY;
  if (!apiKey) {
    throw new Error('WeatherAPI key not configured');
  }

  const targetDateStr = date.split('T')[0]; // Format: YYYY-MM-DD
  const diffDays = differenceInCalendarDays(parseISO(targetDateStr), parseISO(zonedDayKey(new Date())));

  if (diffDays < 0) {
    throw new Error('Forecast date must be today or in the future.');
  }

  if (diffDays > 14) {
    throw new Error('Weather forecast is only available up to 14 days in the future');
  }

  const response = await axios.get(`${baseURL}/forecast.json`, {
    params: {
      key: apiKey,
      q: location,
      days: Math.min(diffDays + 1, 14),
      aqi: 'no',
      alerts: 'no',
    },
  });

  const data = response.data;

  const dayForecast = data.forecast.forecastday.find((day: any) => day.date === targetDateStr);

  if (!dayForecast) {
    throw new Error(`Forecast not available for ${targetDateStr}`);
  }

  const dayData = dayForecast.day;

  return {
    location: `${data.location.name}, ${data.location.country}`,
    coords: {
      lat: data.location.lat,
      lon: data.location.lon,
    },
    date: targetDateStr,
    temperature: Math.round(dayData.avgtemp_c),
    temperatureMin: Math.round(dayData.mintemp_c),
    temperatureMax: Math.round(dayData.maxtemp_c),
    feelsLike: Math.round(dayData.avgtemp_c),
    condition: dayData.condition.text,
    conditionCode: dayData.condition.code,
    humidity: dayData.avghumidity,
    windSpeed: dayData.maxwind_kph,
    chanceOfRain: dayData.daily_chance_of_rain,
  };
}
