"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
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
import {
  farmCosts,
  fieldCosts,
  unallocatedCostCents,
} from "@/lib/costs";
import { formatCents, formatDueDate } from "@/lib/finance";
import {
  getOfflineDb,
  type LocalCostCenter,
  type LocalFarm,
  type LocalField,
  type LocalFinanceEntry,
  type LocalLot,
} from "@/lib/offline/db";
import {
  getSyncSnapshot,
  syncNow,
  type SyncSnapshot,
} from "@/lib/offline/sync";

type CostsData = {
  farms: LocalFarm[];
  fields: LocalField[];
  lots: LocalLot[];
  centers: LocalCostCenter[];
  entries: LocalFinanceEntry[];
  snapshot: SyncSnapshot;
};

function formatArea(value: number): string {
  return `${value.toLocaleString("pt-BR", {
    maximumFractionDigits: 2,
  })} ha`;
}

export function CostsClient() {
  const [data, setData] = useState<CostsData | null>(null);
  const [expandedFieldId, setExpandedFieldId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const db = getOfflineDb();
    const [farms, fields, lots, centers, entries, snapshot] =
      await Promise.all([
        db.farms.orderBy("name").toArray(),
        db.fields.toArray(),
        db.lots.orderBy("name").toArray(),
        db.costCenters.toArray(),
        db.financeEntries.toArray(),
        getSyncSnapshot(),
      ]);

    fields.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    setData({ farms, fields, lots, centers, entries, snapshot });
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
    const centers = data?.centers ?? [];
    const entries = data?.entries ?? [];

    return {
      farms: farmCosts({ farms, fields, lots, centers, entries }),
      fields: fieldCosts({ farms, fields, centers, entries }),
      unallocated: unallocatedCostCents(entries, centers),
    };
  }, [data]);

  const {
    farms: farmBreakdown,
    fields: fieldBreakdown,
    unallocated,
  } = breakdown;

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
