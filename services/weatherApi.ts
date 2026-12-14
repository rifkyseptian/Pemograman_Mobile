import { ApiError, fetchWithTimeout, readApiResponse } from './apiRequest';

export interface CurrentWeather {
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  windSpeed: number;
  description: string;
}

function describeWeather(code: number): string {
  if (code === 0) return 'Cerah';
  if (code <= 2) return 'Cerah berawan';
  if (code === 3) return 'Berawan';
  if (code === 45 || code === 48) return 'Berkabut';
  if (code >= 51 && code <= 57) return 'Gerimis';
  if (code >= 61 && code <= 67) return 'Hujan';
  if (code >= 71 && code <= 77) return 'Salju';
  if (code >= 80 && code <= 82) return 'Hujan lokal';
  if (code === 85 || code === 86) return 'Hujan salju';
  if (code >= 95) return 'Badai petir';
  return 'Kondisi cuaca tidak diketahui';
}

export async function getCurrentWeather(latitude: number, longitude: number, signal?: AbortSignal): Promise<CurrentWeather> {
  const query = new URLSearchParams({
    latitude: String(latitude), longitude: String(longitude),
    current: 'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m',
    timezone: 'auto',
  });
  const response = await fetchWithTimeout(`https://api.open-meteo.com/v1/forecast?${query.toString()}`, {
    headers: { Accept: 'application/json' }, signal,
  });
  const payload = await readApiResponse<{ current?: { temperature_2m?: number; apparent_temperature?: number; relative_humidity_2m?: number; wind_speed_10m?: number; weather_code?: number } }>(response);
  const current = payload?.current;
  if (!current || !Number.isFinite(current.temperature_2m) || !Number.isFinite(current.weather_code)) {
    throw new ApiError('invalid-response', 'Data cuaca dari layanan tidak lengkap.');
  }
  return {
    temperature: current.temperature_2m!,
    apparentTemperature: current.apparent_temperature ?? current.temperature_2m!,
    humidity: current.relative_humidity_2m ?? 0,
    windSpeed: current.wind_speed_10m ?? 0,
    description: describeWeather(current.weather_code!),
  };
}
