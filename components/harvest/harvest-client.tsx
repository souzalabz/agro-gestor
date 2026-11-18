"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { RefreshCw, Wheat } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { formatDate } from "@/lib/format";
import {
  HARVEST_UNIT_LABELS,
  HARVEST_UNIT_OPTIONS,
  productivityScHa,
  toSacas,
} from "@/lib/harvest";
import {
  getOfflineDb,
  type HarvestUnit,
  type LocalFarm,
  type LocalField,
  type LocalHarvest,
} from "@/lib/offline/db";
import {
  getSyncSnapshot,
  recordHarvest,
  syncNow,
  type SyncSnapshot,
} from "@/lib/offline/sync";

type HarvestData = {
  farms: LocalFarm[];
  fields: LocalField[];
  harvests: LocalHarvest[];
  snapshot: SyncSnapshot;
};

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatNumber(value: number, digits = 2): string {
  return value.toLocaleString("pt-BR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

export function HarvestClient() {
  const [data, setData] = useState<HarvestData | null>(null);
  const [farmId, setFarmId] = useState("");
  const [fieldId, setFieldId] = useState("");
  const [seasonLabel, setSeasonLabel] = useState("");
  const [date, setDate] = useState(today());
  const [area, setArea] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState<HarvestUnit>("sc");
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const db = getOfflineDb();
    const [farms, fields, harvests, snapshot] = await Promise.all([
      db.farms.orderBy("name").toArray(),
      db.fields.toArray(),
      db.harvests.orderBy("harvested_at").reverse().limit(40).toArray(),
      getSyncSnapshot(),
    ]);

    fields.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    setData({ farms, fields, harvests, snapshot });
    setFarmId((current) => current || farms[0]?.id || "");
  }, []);

  useEffect(() => {
    let active = true;

    const run = () => {
      if (active) void load();
    };

    run();
    window.addEventListener("agro:sync", run);
    return () => {
      active = false;
      window.removeEventListener("agro:sync", run);
    };
  }, [load]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setError(null);

    const fieldsForFarm =
      data?.fields.filter((field) => field.farm_id === farmId) ?? [];
    const selected =
      fieldsForFarm.find((field) => field.id === fieldId) ?? fieldsForFarm[0];

    if (!selected) {
      setError("Cadastre um talhão antes de registrar a colheita.");
      return;
    }
    if (seasonLabel.trim().length === 0) {
      setError("Informe a safra (ex.: Soja 25/26).");
      return;
    }

    const areaValue = area.trim()
      ? Number(area.replace(",", "."))
      : selected.area_ha
        ? Number(selected.area_ha)
        : 0;
    const quantityValue = Number(quantity.replace(",", "."));

    if (!Number.isFinite(areaValue) || areaValue <= 0) {
      setError("Informe a área colhida em hectares.");
      return;
    }
    if (!Number.isFinite(quantityValue) || quantityValue <= 0) {
      setError("Informe a quantidade colhida.");
      return;
    }

    setBusy(true);
    try {
      await recordHarvest({
        farmId: selected.farm_id,
        fieldId: selected.id,
        seasonLabel,
        areaHa: areaValue,
        quantity: quantityValue,
        unit,
        harvestedAt: new Date(`${date}T12:00:00`).toISOString(),
        notes: notes || null,
      });
      setSeasonLabel("");
      setArea("");
      setQuantity("");
      setNotes("");
      setMessage("Colheita registrada neste aparelho.");
      await load();
    } catch {
      setError("Não foi possível salvar a colheita.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSync() {
    setBusy(true);
    try {
      await syncNow();
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted">
          Carregando a colheita deste aparelho…
        </CardContent>
      </Card>
    );
  }

  const farmNames = new Map(data.farms.map((farm) => [farm.id, farm.name]));
  const fieldNames = new Map(
    data.fields.map((field) => [field.id, field.name]),
  );
  const fieldsForFarm = data.fields.filter(
    (field) => field.farm_id === farmId,
  );
  const selectedField =
    fieldsForFarm.find((field) => field.id === fieldId) ?? fieldsForFarm[0];
  const seasonSuggestions = Array.from(
    new Set(data.harvests.map((harvest) => harvest.season_label)),
  );

  const closing = new Map<string, { area: number; sacas: number }>();
  for (const harvest of data.harvests) {
    const current = closing.get(harvest.season_label) ?? {
      area: 0,
      sacas: 0,
    };
    current.area += Number(harvest.area_ha) || 0;
    current.sacas += toSacas(Number(harvest.quantity), harvest.unit);
    closing.set(harvest.season_label, current);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[0.95fr_1.05fr]">
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Registrar colheita</CardTitle>
            <CardDescription>
              Quantidade por talhão e safra; a produtividade é calculada em
              sacas por hectare.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.fields.length === 0 ? (
              <Alert tone="info">
                Nenhum talhão disponível. Cadastre em Lavoura e sincronize antes
                de registrar a colheita.
              </Alert>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Fazenda" htmlFor="harvestFarm" required>
                    <Select
                      id="harvestFarm"
                      value={farmId}
                      onChange={(event) => {
                        setFarmId(event.target.value);
                        setFieldId("");
                        setArea("");
                      }}
                    >
                      {data.farms.map((farm) => (
                        <option key={farm.id} value={farm.id}>
                          {farm.name}
                        </option>
                      ))}
                    </Select>
                  </Field>

                  <Field label="Talhão" htmlFor="harvestField" required>
                    <Select
                      id="harvestField"
                      value={selectedField?.id ?? ""}
                      onChange={(event) => {
                        setFieldId(event.target.value);
                        setArea("");
                      }}
                    >
                      {fieldsForFarm.map((field) => (
                        <option key={field.id} value={field.id}>
                          {field.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                <Field
                  label="Safra"
                  htmlFor="harvestSeason"
                  hint="Use o mesmo nome para agrupar o fechamento."
                  required
                >
                  <Input
                    id="harvestSeason"
                    value={seasonLabel}
                    onChange={(event) => setSeasonLabel(event.target.value)}
                    placeholder="Ex.: Soja 25/26"
                    list="harvest-season-options"
                    maxLength={120}
                  />
                  <datalist id="harvest-season-options">
                    {seasonSuggestions.map((label) => (
                      <option key={label} value={label} />
                    ))}
                  </datalist>
                </Field>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Data" htmlFor="harvestDate" required>
                    <Input
                      id="harvestDate"
                      type="date"
                      value={date}
                      onChange={(event) => setDate(event.target.value)}
                    />
                  </Field>

                  <Field
                    label="Área colhida (ha)"
                    htmlFor="harvestArea"
                    hint="Em branco usa a área do talhão."
                  >
                    <Input
                      id="harvestArea"
                      inputMode="decimal"
                      value={area}
                      onChange={(event) => setArea(event.target.value)}
                      placeholder={selectedField?.area_ha ?? "42,5"}
                    />
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-[1fr_150px]">
                  <Field label="Quantidade" htmlFor="harvestQuantity" required>
                    <Input
                      id="harvestQuantity"
                      inputMode="decimal"
                      value={quantity}
                      onChange={(event) => setQuantity(event.target.value)}
                      placeholder="Ex.: 1200"
                    />
                  </Field>

                  <Field label="Unidade" htmlFor="harvestUnit" required>
                    <Select
                      id="harvestUnit"
                      value={unit}
                      onChange={(event) =>
                        setUnit(event.target.value as HarvestUnit)
                      }
                    >
                      {HARVEST_UNIT_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {HARVEST_UNIT_LABELS[option]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                <Field label="Observações" htmlFor="harvestNotes">
                  <Textarea
                    id="harvestNotes"
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    placeholder="Umidade, perdas, máquina…"
                    maxLength={1000}
                  />
                </Field>

                {error ? <Alert tone="error">{error}</Alert> : null}
                {message ? <Alert tone="success">{message}</Alert> : null}

                <Button type="submit" disabled={busy} className="w-full">
                  <Wheat className="size-4" aria-hidden />
                  {busy ? "Salvando…" : "Registrar colheita"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-2 pt-5">
            <div className="text-xs text-muted">
              {data.harvests.length} colheita(s) · {data.snapshot.pending}{" "}
              pendente(s)
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleSync}
              disabled={busy}
            >
              <RefreshCw className="size-4" aria-hidden />
              Sincronizar agora
            </Button>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Fechamento por safra</CardTitle>
            <CardDescription>
              Área, sacas e produtividade somadas por rótulo de safra.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {closing.size === 0 ? (
              <EmptyState
                title="Nenhuma safra fechada"
                description="Registre a primeira colheita para ver o resumo."
                className="px-3 py-6"
              />
            ) : (
              <ul className="divide-y divide-line">
                {Array.from(closing.entries()).map(([label, totals]) => {
                  const productivity =
                    totals.area > 0 ? totals.sacas / totals.area : null;

                  return (
                    <li
                      key={label}
                      className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{label}</p>
                        <p className="text-xs text-muted">
                          {formatNumber(totals.area)} ha ·{" "}
                          {formatNumber(totals.sacas)} sc
                        </p>
                      </div>
                      <Badge tone="brand">
                        {productivity === null
                          ? "—"
                          : `${formatNumber(productivity, 1)} sc/ha`}
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Colheitas recentes</CardTitle>
            <CardDescription>
              Produtividade calculada no aparelho, mesmo antes de sincronizar.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.harvests.length === 0 ? (
              <EmptyState
                title="Nenhuma colheita registrada"
                description="A primeira colheita aparece aqui."
                className="px-3 py-8"
              />
            ) : (
              <ul className="divide-y divide-line">
                {data.harvests.map((harvest) => {
                  const productivity = productivityScHa(
                    Number(harvest.quantity),
                    harvest.unit,
                    Number(harvest.area_ha),
                  );

                  return (
                    <li
                      key={harvest.id}
                      className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium">
                          {fieldNames.get(harvest.field_id) ?? "Talhão"} ·{" "}
                          {harvest.season_label}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          {farmNames.get(harvest.farm_id) ?? "Fazenda"} ·{" "}
                          {formatNumber(Number(harvest.area_ha))} ha ·{" "}
                          {formatNumber(Number(harvest.quantity))}{" "}
                          {harvest.unit}
                        </p>
                        <p className="mt-1 text-[11px] text-muted">
                          colhido em {formatDate(harvest.harvested_at)}
                        </p>
                      </div>
                      <Badge tone="accent">
                        {productivity === null
                          ? "—"
                          : `${formatNumber(productivity, 1)} sc/ha`}
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
