"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  MapPin,
  RefreshCw,
  Sun,
  Wind,
} from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, Select } from "@/components/ui/field";
import { relativeTime } from "@/lib/format";
import { getOfflineDb, type LocalFarm } from "@/lib/offline/db";
import {
  dayLabel,
  formatRain,
  formatTemperature,
  weatherCacheKey,
  weatherKind,
  weatherLabel,
  type WeatherKind,
  type WeatherResponse,
} from "@/lib/weather";

const CACHE_TTL_MS = 30 * 60 * 1000;

function WeatherGlyph({
  kind,
  className,
}: {
  kind: WeatherKind;
  className?: string;
}) {
  const icons = {
    clear: Sun,
    partly: CloudSun,
    cloudy: Cloud,
    fog: CloudFog,
    drizzle: CloudDrizzle,
    rain: CloudRain,
    showers: CloudRain,
    snow: CloudSnow,
    storm: CloudLightning,
  } as const;
  const Icon = icons[kind];
  return <Icon className={className} aria-hidden />;
}

function readCache(farmId: string): WeatherResponse | null {
  try {
    const raw = window.localStorage.getItem(weatherCacheKey(farmId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WeatherResponse;
    if (!parsed?.fetchedAt || !Array.isArray(parsed.daily)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function WeatherClient() {
  const [farms, setFarms] = useState<LocalFarm[] | null>(null);
  const [farmId, setFarmId] = useState("");
  const [weather, setWeather] = useState<WeatherResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  useEffect(() => {
    let active = true;
    void getOfflineDb()
      .farms.orderBy("name")
      .toArray()
      .then((rows) => {
        if (!active) return;
        setFarms(rows);
        setFarmId((current) => current || rows[0]?.id || "");
      });
    return () => {
      active = false;
    };
  }, []);

  const loadWeather = useCallback(
    async (farm: LocalFarm, force = false) => {
      setError(null);
      if (!farm.city) {
        setWeather(null);
        setError(
          "Esta fazenda não tem cidade cadastrada. Atualize em Fazendas para buscar o clima.",
        );
        return;
      }

      const cached = readCache(farm.id);
      if (cached) setWeather(cached);
      const fresh =
        cached &&
        Date.now() - new Date(cached.fetchedAt).getTime() < CACHE_TTL_MS;
      if (!force && fresh) return;

      if (!navigator.onLine) {
        if (!cached) {
          setError(
            "Sem conexão e sem previsão salva neste aparelho. Conecte para atualizar.",
          );
        }
        return;
      }

      setLoading(true);
      try {
        const params = new URLSearchParams({ city: farm.city });
        if (farm.state) params.set("state", farm.state);
        const response = await fetch(`/api/v1/weather?${params.toString()}`);
        if (response.status === 404) {
          setError(
            "Cidade não encontrada no serviço de clima. Confira a cidade/UF em Fazendas.",
          );
          return;
        }
        if (!response.ok) {
          setError("Não foi possível atualizar o clima agora.");
          return;
        }
        const data = (await response.json()) as WeatherResponse;
        setWeather(data);
        window.localStorage.setItem(
          weatherCacheKey(farm.id),
          JSON.stringify(data),
        );
      } catch {
        setError("Não foi possível atualizar o clima agora.");
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!farmId || !farms) return;
    const farm = farms.find((item) => item.id === farmId);
    if (farm) void loadWeather(farm);
  }, [farmId, farms, loadWeather]);

  if (!farms) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted">
          Carregando as fazendas deste aparelho…
        </CardContent>
      </Card>
    );
  }

  const farm = farms.find((item) => item.id === farmId) ?? null;
  const currentKind = weather
    ? weatherKind(weather.current.weatherCode)
    : "cloudy";

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 pt-5">
          <div className="min-w-52 flex-1">
            <Field label="Fazenda" htmlFor="weatherFarm">
              <Select
                id="weatherFarm"
                value={farmId}
                onChange={(event) => {
                  setFarmId(event.target.value);
                  setWeather(null);
                  setError(null);
                }}
              >
                {farms.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.city ? ` · ${item.city}` : ""}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => farm && void loadWeather(farm, true)}
            disabled={loading || !farm}
          >
            <RefreshCw className="size-4" aria-hidden />
            {loading ? "Atualizando…" : "Atualizar clima"}
          </Button>
          {!online ? (
            <p className="w-full text-xs text-muted">
              Sem conexão: exibindo a última previsão salva neste aparelho.
            </p>
          ) : null}
        </CardContent>
      </Card>

      {farms.length === 0 ? (
        <Alert tone="info">
          Cadastre uma fazenda com cidade/UF para ver a previsão.{" "}
          <Link href="/fazendas" className="font-medium underline">
            Abrir Fazendas
          </Link>
        </Alert>
      ) : null}

      {error ? (
        <Alert tone="error">
          {error}{" "}
          <Link href="/fazendas" className="font-medium underline">
            Revisar fazenda
          </Link>
        </Alert>
      ) : null}

      {weather ? (
        <>
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-6 pt-6">
              <div className="flex items-center gap-5">
                <WeatherGlyph
                  kind={currentKind}
                  className="size-16 text-brand-600"
                />
                <div>
                  <p className="text-4xl font-semibold tracking-tight tabular-nums">
                    {formatTemperature(weather.current.temperatureC)}
                  </p>
                  <p className="text-sm font-medium">
                    {weatherLabel(weather.current.weatherCode)}
                  </p>
                  <p className="mt-1 flex items-center gap-1 text-xs text-muted">
                    <MapPin className="size-3.5" aria-hidden />
                    {weather.place.name}
                    {weather.place.admin1 ? `, ${weather.place.admin1}` : ""}
                  </p>
                </div>
              </div>
              <div className="space-y-1 text-sm text-muted">
                <p className="flex items-center gap-1.5">
                  <Wind className="size-4" aria-hidden />
                  Vento {Math.round(weather.current.windKmh)} km/h
                </p>
                <p className="text-xs">
                  Atualizado {relativeTime(weather.fetchedAt)}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Próximos 7 dias</CardTitle>
              <CardDescription>
                Temperaturas e chuva previstas para {farm?.name ?? "a fazenda"}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
                {weather.daily.map((day, index) => (
                  <div
                    key={day.date}
                    className="rounded-lg border border-line bg-surface p-3 text-center"
                  >
                    <p className="text-xs font-medium capitalize">
                      {dayLabel(day.date, index)}
                    </p>
                    <WeatherGlyph
                      kind={weatherKind(day.weatherCode)}
                      className="mx-auto mt-2 size-7 text-brand-600"
                    />
                    <p className="mt-2 text-sm font-medium tabular-nums">
                      {formatTemperature(day.maxC)}{" "}
                      <span className="font-normal text-muted">
                        {formatTemperature(day.minC)}
                      </span>
                    </p>
                    <p className="mt-1 text-[11px] text-muted">
                      {formatRain(day.rainMm)} · {day.rainProbability}%
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
