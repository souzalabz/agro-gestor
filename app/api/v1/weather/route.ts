import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import type {
  WeatherCurrent,
  WeatherDay,
  WeatherPlace,
  WeatherResponse,
} from "@/lib/weather";

type GeocodeResult = {
  results?: Array<{
    name: string;
    admin1?: string;
    latitude: number;
    longitude: number;
  }>;
};

type ForecastResult = {
  current?: {
    temperature_2m?: number;
    weather_code?: number;
    wind_speed_10m?: number;
  };
  daily?: {
    time?: string[];
    weather_code?: number[];
    temperature_2m_max?: number[];
    temperature_2m_min?: number[];
    precipitation_sum?: number[];
    precipitation_probability_max?: number[];
  };
};

const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";

async function resolvePlace(
  city: string,
  state: string,
): Promise<WeatherPlace | null> {
  const url = new URL(GEOCODE_URL);
  url.searchParams.set("name", city);
  url.searchParams.set("count", "5");
  url.searchParams.set("language", "pt");
  url.searchParams.set("format", "json");
  url.searchParams.set("countryCode", "BR");

  const response = await fetch(url, {
    next: { revalidate: 86_400 },
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return null;

  const data = (await response.json()) as GeocodeResult;
  const results = data.results ?? [];
  const normalizedState = state.trim().toUpperCase();
  const preferred =
    results.find(
      (item) =>
        normalizedState.length > 0 &&
        (item.admin1 ?? "").toUpperCase().includes(normalizedState),
    ) ??
    results.find((item) => item.admin1) ??
    results[0];

  if (!preferred) return null;

  return {
    name: preferred.name,
    admin1: preferred.admin1 ?? null,
    latitude: preferred.latitude,
    longitude: preferred.longitude,
  };
}

async function fetchForecast(place: WeatherPlace): Promise<WeatherResponse> {
  const url = new URL(FORECAST_URL);
  url.searchParams.set("latitude", String(place.latitude));
  url.searchParams.set("longitude", String(place.longitude));
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("forecast_days", "7");
  url.searchParams.set("current", "temperature_2m,weather_code,wind_speed_10m");
  url.searchParams.set(
    "daily",
    "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max",
  );

  const response = await fetch(url, {
    next: { revalidate: 1800 },
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`forecast ${response.status}`);

  const data = (await response.json()) as ForecastResult;
  const daily = data.daily;
  const current = data.current;

  if (!daily?.time || !current) throw new Error("forecast sem dados");

  const days: WeatherDay[] = daily.time.map((date, index) => ({
    date,
    weatherCode: Number(daily.weather_code?.[index] ?? 3),
    minC: Number(daily.temperature_2m_min?.[index] ?? 0),
    maxC: Number(daily.temperature_2m_max?.[index] ?? 0),
    rainMm: Number(daily.precipitation_sum?.[index] ?? 0),
    rainProbability: Number(
      daily.precipitation_probability_max?.[index] ?? 0,
    ),
  }));

  const currentWeather: WeatherCurrent = {
    temperatureC: Number(current.temperature_2m ?? 0),
    weatherCode: Number(current.weather_code ?? 3),
    windKmh: Number(current.wind_speed_10m ?? 0),
  };

  return {
    place,
    fetchedAt: new Date().toISOString(),
    current: currentWeather,
    daily: days,
  };
}

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const rate = checkRateLimit(`weather:${session.user.id}`, 30, 60 * 1000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "RATE_LIMITED" },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      },
    );
  }

  const { searchParams } = new URL(request.url);
  const city = (searchParams.get("city") ?? "").trim();
  const state = (searchParams.get("state") ?? "").trim();

  if (city.length < 2) {
    return NextResponse.json({ error: "CITY_REQUIRED" }, { status: 400 });
  }

  try {
    const place = await resolvePlace(city, state);
    if (!place) {
      return NextResponse.json({ error: "CITY_NOT_FOUND" }, { status: 404 });
    }

    const weather = await fetchForecast(place);
    return NextResponse.json(weather, {
      headers: { "cache-control": "private, max-age=900" },
    });
  } catch (error) {
    console.error("Clima indisponível:", error);
    return NextResponse.json({ error: "WEATHER_UNAVAILABLE" }, { status: 502 });
  }
}
