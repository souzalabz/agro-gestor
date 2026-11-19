"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { RefreshCw } from "lucide-react";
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
import { Field, Input } from "@/components/ui/field";
import {
  farmCosts,
  fieldCosts,
  lotCosts,
  unallocatedCostCents,
} from "@/lib/costs";
import { formatCents, formatDueDate } from "@/lib/finance";
import { formatDate } from "@/lib/format";
import {
  getOfflineDb,
  type AnimalCategory,
  type LocalAnimal,
  type LocalCarcassYield,
  type LocalCostCenter,
  type LocalFarm,
  type LocalField,
  type LocalFinanceEntry,
  type LocalLot,
  type LocalWeighing,
} from "@/lib/offline/db";
import {
  getSyncSnapshot,
  recordCarcassYield,
  syncNow,
  type SyncSnapshot,
} from "@/lib/offline/sync";

type CostsData = {
  farms: LocalFarm[];
  fields: LocalField[];
  lots: LocalLot[];
  animals: LocalAnimal[];
  weighings: LocalWeighing[];
  centers: LocalCostCenter[];
  entries: LocalFinanceEntry[];
  yields: LocalCarcassYield[];
  snapshot: SyncSnapshot;
};

const CATEGORY_ORDER: AnimalCategory[] = [
  "calf",
  "heifer",
  "steer",
  "bull",
  "cow",
  "ox",
];

const CATEGORY_LABELS: Record<AnimalCategory, string> = {
  calf: "Bezerro",
  heifer: "Novilha",
  steer: "Garrote",
  bull: "Touro",
  cow: "Vaca",
  ox: "Boi",
};

function formatArea(value: number): string {
  return `${value.toLocaleString("pt-BR", {
    maximumFractionDigits: 2,
  })} ha`;
}

function formatWeight(value: number): string {
  return `${value.toLocaleString("pt-BR", {
    maximumFractionDigits: 1,
  })} kg`;
}

function formatArrobas(value: number): string {
  return `${value.toLocaleString("pt-BR", {
    maximumFractionDigits: 2,
  })} @`;
}

export function CostsClient({ canManage }: { canManage: boolean }) {
  const [data, setData] = useState<CostsData | null>(null);
  const [expandedFieldId, setExpandedFieldId] = useState<string | null>(null);
  const [expandedLotId, setExpandedLotId] = useState<string | null>(null);
  const [yieldDrafts, setYieldDrafts] = useState<Record<string, string>>({});
  const [yieldMessage, setYieldMessage] = useState<string | null>(null);
  const [yieldError, setYieldError] = useState<string | null>(null);
  const [yieldBusy, setYieldBusy] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const db = getOfflineDb();
    const [farms, fields, lots, animals, weighings, centers, entries, yields, snapshot] =
      await Promise.all([
        db.farms.orderBy("name").toArray(),
        db.fields.toArray(),
        db.lots.orderBy("name").toArray(),
        db.animals.toArray(),
        db.weighings.toArray(),
        db.costCenters.toArray(),
        db.financeEntries.toArray(),
        db.carcassYields.toArray(),
        getSyncSnapshot(),
      ]);

    fields.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    setData({
      farms,
      fields,
      lots,
      animals,
      weighings,
      centers,
      entries,
      yields,
      snapshot,
    });
    setYieldDrafts((current) => {
      const next = { ...current };
      for (const row of yields) {
        if (next[row.category] === undefined) {
          next[row.category] = String(row.yield_percent);
        }
      }
      return next;
    });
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

  const breakdown = useMemo(() => {
    const farms = data?.farms ?? [];
    const fields = data?.fields ?? [];
    const lots = data?.lots ?? [];
    const animals = data?.animals ?? [];
    const weighings = data?.weighings ?? [];
    const centers = data?.centers ?? [];
    const entries = data?.entries ?? [];
    const yields = data?.yields ?? [];

    return {
      farms: farmCosts({ farms, fields, lots, centers, entries }),
      fields: fieldCosts({ farms, fields, centers, entries }),
      lots: lotCosts({
        farms,
        lots,
        animals,
        weighings,
        centers,
        entries,
        yields,
      }),
      unallocated: unallocatedCostCents(entries, centers),
    };
  }, [data]);

  const {
    farms: farmBreakdown,
    fields: fieldBreakdown,
    lots: lotBreakdown,
    unallocated,
  } = breakdown;

  async function handleYields(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setYieldMessage(null);
    setYieldError(null);

    const updates: Array<{ category: AnimalCategory; value: number }> = [];

    for (const category of CATEGORY_ORDER) {
      const raw = (yieldDrafts[category] ?? "").trim();
      if (raw.length === 0) continue;
      const value = Number(raw.replace(",", "."));
      if (!Number.isFinite(value) || value <= 0 || value > 100) {
        setYieldError(
          `Rendimento inválido para ${CATEGORY_LABELS[category].toLowerCase()}. Use um valor entre 1% e 100%.`,
        );
        return;
      }
      updates.push({ category, value });
    }

    if (updates.length === 0) {
      setYieldError("Informe ao menos um rendimento de carcaça.");
      return;
    }

    setYieldBusy(true);
    try {
      for (const update of updates) {
        await recordCarcassYield({
          category: update.category,
          yieldPercent: update.value,
        });
      }
      setYieldMessage("Rendimentos salvos neste aparelho.");
      await load();
    } catch {
      setYieldError("Não foi possível salvar os rendimentos.");
    } finally {
      setYieldBusy(false);
    }
  }

  function applyDefaultYields() {
    const next: Record<string, string> = {};
    for (const category of CATEGORY_ORDER) {
      next[category] = "50";
    }
    setYieldDrafts(next);
    setYieldMessage(null);
    setYieldError(null);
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
          Calculando os custos deste aparelho…
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Alert tone="info">
        Custo = contas a pagar pagas e em aberto. O rateio vem do centro de
        custo ligado ao talhão. Despesas da fazenda sem talhão entram no custo
        por hectare da fazenda; despesas de lote ficam separadas.
      </Alert>

      {unallocated > 0 ? (
        <Alert tone="info">
          {formatCents(unallocated)} em contas sem fazenda nem centro de custo.
          Esses valores não entram no custo por hectare até serem alocados.
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Rendimento de carcaça</CardTitle>
          <CardDescription>
            Percentual do peso vivo que vira carcaça. A faixa típica é 50–56% e
            varia por categoria; ajuste com o frigorífico.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.yields.length === 0 ? (
            <Alert tone="info">
              Sem rendimento configurado, o custo por arroba fica incompleto.
              Use o padrão de 50% e ajuste depois se precisar.
            </Alert>
          ) : null}

          <form onSubmit={handleYields} className="mt-3 space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              {CATEGORY_ORDER.map((category) => (
                <Field
                  key={category}
                  label={`${CATEGORY_LABELS[category]} (%)`}
                  htmlFor={`yield-${category}`}
                >
                  <Input
                    id={`yield-${category}`}
                    inputMode="decimal"
                    value={yieldDrafts[category] ?? ""}
                    onChange={(event) =>
                      setYieldDrafts((current) => ({
                        ...current,
                        [category]: event.target.value,
                      }))
                    }
                    placeholder="50"
                    disabled={!canManage}
                  />
                </Field>
              ))}
            </div>

            {yieldError ? <Alert tone="error">{yieldError}</Alert> : null}
            {yieldMessage ? <Alert tone="success">{yieldMessage}</Alert> : null}

            {canManage ? (
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={yieldBusy}>
                  {yieldBusy ? "Salvando…" : "Salvar rendimentos"}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={applyDefaultYields}
                  disabled={yieldBusy}
                >
                  Usar 50% em todas
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted">
                Somente leitura para o seu papel.
              </p>
            )}
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {farmBreakdown.map((farm) => (
          <Card key={farm.farmId}>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>{farm.farmName}</CardTitle>
                  <CardDescription>
                    {formatArea(farm.areaHa)} em {farm.fieldCount} talhão(ões)
                  </CardDescription>
                </div>
                <Badge tone={farm.complete ? "success" : "accent"}>
                  {farm.complete ? "Completo" : "Incompleto"}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <p className="text-2xl font-semibold tabular-nums">
                  {farm.complete && farm.costPerHaCents !== null
                    ? formatCents(farm.costPerHaCents)
                    : "—"}
                </p>
                <p className="text-xs text-muted">custo por hectare</p>
              </div>

              {!farm.complete ? (
                <Alert tone="info">
                  Informe a área dos talhões e registre custos para fechar o
                  custo por hectare. Sem isso o número fica incompleto, não
                  zero.
                </Alert>
              ) : null}

              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-xs text-muted">Custo total</dt>
                  <dd className="font-medium tabular-nums">
                    {formatCents(farm.totalCents)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Nos talhões</dt>
                  <dd className="font-medium tabular-nums">
                    {formatCents(farm.fieldCostCents)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Estrutura da fazenda</dt>
                  <dd className="font-medium tabular-nums">
                    {formatCents(farm.overheadCents)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Custos de lote</dt>
                  <dd className="font-medium tabular-nums">
                    {formatCents(farm.lotCostCents)}
                  </dd>
                </div>
              </dl>

              {farm.lotCostCents > 0 ? (
                <p className="text-xs text-muted">
                  Custos de lote não entram no custo por hectare; serão usados
                  no custo por arroba.
                </p>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Custo por talhão</CardTitle>
          <CardDescription>
            Só entram contas ligadas a centros de custo com talhão. O custo da
            estrutura da fazenda não é rateado aqui.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {fieldBreakdown.length === 0 ? (
            <EmptyState
              title="Nenhum talhão cadastrado"
              description="Cadastre talhões em Lavoura e vincule um centro de custo a eles."
              className="px-3 py-8"
            />
          ) : (
            <ul className="divide-y divide-line">
              {fieldBreakdown.map((field) => {
                const expanded = expandedFieldId === field.fieldId;

                return (
                  <li key={field.fieldId} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {field.fieldName}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          {field.farmName} · {formatArea(field.areaHa)} ·{" "}
                          {formatCents(field.costCents)} de custo
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-medium tabular-nums">
                          {field.complete && field.costPerHaCents !== null
                            ? formatCents(field.costPerHaCents)
                            : "—"}
                        </p>
                        <Badge
                          tone={field.complete ? "success" : "accent"}
                          className="mt-1"
                        >
                          {field.complete ? "por hectare" : "Incompleto"}
                        </Badge>
                      </div>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-xs text-muted">
                        {field.entries.length} lançamento(s)
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={field.entries.length === 0}
                        onClick={() =>
                          setExpandedFieldId(expanded ? null : field.fieldId)
                        }
                      >
                        {expanded ? "Ocultar origem" : "Ver origem"}
                      </Button>
                    </div>

                    {expanded ? (
                      <ul className="mt-2 space-y-1 rounded-lg border border-line bg-canvas p-3">
                        {field.entries.map((entry) => (
                          <li
                            key={entry.id}
                            className="flex items-start justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium">
                                {entry.description}
                              </p>
                              <p className="text-muted">
                                Vence em {formatDueDate(entry.due_date)}
                                {entry.category ? ` · ${entry.category}` : ""}
                              </p>
                            </div>
                            <div className="shrink-0 text-right">
                              <p className="tabular-nums">
                                {formatCents(entry.amount_cents)}
                              </p>
                              <Badge
                                tone={
                                  entry.status === "paid" ? "neutral" : "accent"
                                }
                              >
                                {entry.status === "paid" ? "Paga" : "Em aberto"}
                              </Badge>
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Custo por arroba</CardTitle>
          <CardDescription>
            Peso vivo mais recente por animal, rendimento da categoria e contas
            ligadas ao lote. A estrutura da fazenda não é rateada aqui.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {lotBreakdown.length === 0 ? (
            <EmptyState
              title="Nenhum lote cadastrado"
              description="Cadastre lotes em Rebanho e vincule um centro de custo a eles."
              className="px-3 py-8"
            />
          ) : (
            <ul className="divide-y divide-line">
              {lotBreakdown.map((lot) => {
                const expanded = expandedLotId === lot.lotId;
                const reasons: string[] = [];
                if (lot.headCount === 0) reasons.push("sem animais");
                if (lot.missingWeighings > 0) {
                  reasons.push(`${lot.missingWeighings} sem pesagem`);
                }
                if (lot.missingYields > 0) {
                  reasons.push(`${lot.missingYields} sem rendimento`);
                }
                if (lot.costCents === 0) reasons.push("sem custo no lote");

                return (
                  <li key={lot.lotId} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {lot.lotName}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          {lot.farmName} · {lot.headCount} cabeça(s) ·{" "}
                          {formatWeight(lot.liveWeightKg)}
                        </p>
                        <p className="mt-1 text-[11px] text-muted">
                          {formatArrobas(lot.arrobas)} ·{" "}
                          {formatCents(lot.costCents)} de custo
                          {lot.latestWeighingAt
                            ? ` · última pesagem em ${formatDate(
                                lot.latestWeighingAt,
                              )}`
                            : ""}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-medium tabular-nums">
                          {lot.complete && lot.costPerArrobaCents !== null
                            ? `${formatCents(lot.costPerArrobaCents)}/@`
                            : "—"}
                        </p>
                        <Badge
                          tone={lot.complete ? "success" : "accent"}
                          className="mt-1"
                        >
                          {lot.complete ? "por arroba" : "Incompleto"}
                        </Badge>
                      </div>
                    </div>

                    {!lot.complete && reasons.length > 0 ? (
                      <p className="mt-1 text-xs text-muted">
                        Falta: {reasons.join(" · ")}.
                      </p>
                    ) : null}

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-xs text-muted">
                        {lot.entries.length} lançamento(s)
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={lot.entries.length === 0}
                        onClick={() =>
                          setExpandedLotId(expanded ? null : lot.lotId)
                        }
                      >
                        {expanded ? "Ocultar origem" : "Ver origem"}
                      </Button>
                    </div>

                    {expanded ? (
                      <ul className="mt-2 space-y-1 rounded-lg border border-line bg-canvas p-3">
                        {lot.entries.map((entry) => (
                          <li
                            key={entry.id}
                            className="flex items-start justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium">
                                {entry.description}
                              </p>
                              <p className="text-muted">
                                Vence em {formatDueDate(entry.due_date)}
                                {entry.category ? ` · ${entry.category}` : ""}
                              </p>
                            </div>
                            <div className="shrink-0 text-right">
                              <p className="tabular-nums">
                                {formatCents(entry.amount_cents)}
                              </p>
                              <Badge
                                tone={
                                  entry.status === "paid" ? "neutral" : "accent"
                                }
                              >
                                {entry.status === "paid" ? "Paga" : "Em aberto"}
                              </Badge>
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-2 pt-5">
          <div className="text-xs text-muted">
            {data.entries.length} conta(s) · {data.centers.length} centro(s) de
            custo · {data.snapshot.pending} pendente(s)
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
  );
}
