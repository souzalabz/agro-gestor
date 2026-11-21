export type WeatherKind =
  | "clear"
  | "partly"
  | "cloudy"
  | "fog"
  | "drizzle"
  | "rain"
  | "showers"
  | "snow"
  | "storm";

export type WeatherPlace = {
  name: string;
  admin1: string | null;
  latitude: number;
  longitude: number;
};

export type WeatherCurrent = {
  temperatureC: number;
  weatherCode: number;
  windKmh: number;
};

export type WeatherDay = {
  date: string;
  weatherCode: number;
  minC: number;
  maxC: number;
  rainMm: number;
  rainProbability: number;
};

export type WeatherResponse = {
  place: WeatherPlace;
  fetchedAt: string;
  current: WeatherCurrent;
  daily: WeatherDay[];
};

export function weatherKind(code: number): WeatherKind {
  if (code === 0) return "clear";
  if (code === 1 || code === 2) return "partly";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 57) return "drizzle";
  if (code >= 61 && code <= 67) return "rain";
  if (code >= 71 && code <= 77) return "snow";
  if (code >= 80 && code <= 82) return "showers";
  if (code >= 85 && code <= 86) return "snow";
  if (code >= 95) return "storm";
  return "cloudy";
}

export function weatherLabel(code: number): string {
  const kind = weatherKind(code);
  const labels: Record<WeatherKind, string> = {
    clear: "Céu limpo",
    partly: "Parcialmente nublado",
    cloudy: "Nublado",
    fog: "Neblina",
    drizzle: "Garoa",
    rain: "Chuva",
    showers: "Pancadas de chuva",
    snow: "Neve",
    storm: "Tempestade",
  };
  return labels[kind];
}

export function weatherCacheKey(farmId: string): string {
  return `agro:weather:${farmId}`;
}

export function formatTemperature(value: number): string {
  return `${Math.round(value)}°C`;
}

export function formatRain(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0 mm";
  return `${value.toLocaleString("pt-BR", {
    maximumFractionDigits: 1,
  })} mm`;
}

export function dayLabel(date: string, index: number): string {
  if (index === 0) return "Hoje";
  if (index === 1) return "Amanhã";
  const parsed = new Date(`${date}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString("pt-BR", { weekday: "short" });
}
