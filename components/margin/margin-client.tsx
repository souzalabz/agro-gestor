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
import { formatCents, formatDueDate } from "@/lib/finance";
import {
  marginByActivity,
  marginByLot,
  marginBySeason,
} from "@/lib/margin";
import {
  getOfflineDb,
  type LocalCostCenter,
  type LocalFarm,
  type LocalFinanceEntry,
  type LocalLot,
} from "@/lib/offline/db";
import {
  getSyncSnapshot,
  syncNow,
  type SyncSnapshot,
} from "@/lib/offline/sync";

type MarginData = {
  farms: LocalFarm[];
  lots: LocalLot[];
  centers: LocalCostCenter[];
  entries: LocalFinanceEntry[];
  snapshot: SyncSnapshot;
};

type MarginTab = "season" | "lot" | "activity";

const TAB_LABELS: Record<MarginTab, string> = {
  season: "Por safra",
  lot: "Por lote",
  activity: "Por atividade",
};

const TAB_EMPTY: Record<MarginTab, string> = {
  season: "Nenhuma safra com receita ou custo",
  lot: "Nenhum lote com receita ou custo",
  activity: "Nenhuma atividade com receita ou custo",
};

function formatPercent(value: number | null): string {
  if (value === null) return "—";
  return `${value.toLocaleString("pt-BR", {
    maximumFractionDigits: 1,
  })}%`;
}

export function MarginClient() {
  const [data, setData] = useState<MarginData | null>(null);
  const [tab, setTab] = useState<MarginTab>("season");
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const db = getOfflineDb();
    const [farms, lots, centers, entries, snapshot] = await Promise.all([
      db.farms.orderBy("name").toArray(),
      db.lots.orderBy("name").toArray(),
      db.costCenters.toArray(),
      db.financeEntries.toArray(),
      getSyncSnapshot(),
    ]);

    setData({ farms, lots, centers, entries, snapshot });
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

  const margins = useMemo(() => {
    const centers = data?.centers ?? [];
    const entries = data?.entries ?? [];
    const lots = data?.lots ?? [];

    return {
      season: marginBySeason(centers, entries),
      lot: marginByLot(centers, lots, entries),
      activity: marginByActivity(centers, entries),
    };
  }, [data]);

  const active = margins[tab];
  const totals = useMemo(() => {
    let revenueCents = 0;
    let costCents = 0;
    for (const row of active.rows) {
      revenueCents += row.revenueCents;
      costCents += row.costCents;
    }
    return {
      revenueCents,
      costCents,
      marginCents: revenueCents - costCents,
    };
  }, [active]);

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
          Calculando a margem deste aparelho…
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Alert tone="info">
        Margem = receitas − custos (contas pagas e em aberto) ligados ao centro
        de custo. Só entra o que está no centro; o que está fora aparece
        separado, sem rateio inventado.
      </Alert>

      <div className="flex flex-wrap gap-2">
        {(Object.keys(TAB_LABELS) as MarginTab[]).map((option) => (
          <Button
            key={option}
            type="button"
            size="sm"
            variant={tab === option ? "primary" : "secondary"}
            onClick={() => {
              setTab(option);
              setExpandedKey(null);
            }}
          >
            {TAB_LABELS[option]}
          </Button>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <SummaryCard label="Receita" value={formatCents(totals.revenueCents)} />
        <SummaryCard label="Custo" value={formatCents(totals.costCents)} />
        <SummaryCard
          label="Margem"
          value={formatCents(totals.marginCents)}
          negative={totals.marginCents < 0}
        />
      </div>

      {active.unallocated.count > 0 ? (
        <Alert tone="info">
          {active.unallocated.count} lançamento(s) fora desta visão:{" "}
          {formatCents(active.unallocated.revenueCents)} de receita e{" "}
          {formatCents(active.unallocated.costCents)} de custo. Eles não entram
          na margem até receberem o vínculo correspondente.
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{TAB_LABELS[tab]}</CardTitle>
          <CardDescription>
            Receita menos custo, com a composição de cada número.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {active.rows.length === 0 ? (
            <EmptyState
              title={TAB_EMPTY[tab]}
              description="Vincule receitas e custos a um centro de custo com safra, lote ou atividade."
              className="px-3 py-8"
            />
          ) : (
            <ul className="divide-y divide-line">
              {active.rows.map((row) => {
                const expanded = expandedKey === row.key;

                return (
                  <li key={row.key} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {row.label}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          Receita {formatCents(row.revenueCents)} · custo{" "}
                          {formatCents(row.costCents)} ·{" "}
                          {row.entries.length} lançamento(s)
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p
                          className={`text-sm font-medium tabular-nums ${
                            row.marginCents < 0 ? "text-red-700" : "text-ink"
                          }`}
                        >
                          {formatCents(row.marginCents)}
                        </p>
                        <Badge
                          tone={row.complete ? "success" : "accent"}
                          className="mt-1"
                        >
                          {row.complete
                            ? formatPercent(row.marginPercent)
                            : "Incompleto"}
                        </Badge>
                      </div>
                    </div>

                    {!row.complete ? (
                      <p className="mt-1 text-xs text-muted">
                        {row.revenueCents === 0
                          ? "Sem receita vinculada"
                          : "Sem custo vinculado"}
                        .
                      </p>
                    ) : null}

                    <div className="mt-2 flex items-center justify-end">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          setExpandedKey(expanded ? null : row.key)
                        }
                      >
                        {expanded ? "Ocultar origem" : "Ver origem"}
                      </Button>
                    </div>

                    {expanded ? (
                      <ul className="mt-2 space-y-1 rounded-lg border border-line bg-canvas p-3">
                        {row.entries.map((entry) => (
                          <li
                            key={entry.id}
                            className="flex items-start justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium">
                                {entry.description}
                              </p>
                              <p className="text-muted">
                                Vence em {formatDueDate(entry.due_date)} ·{" "}
                                {entry.kind === "receivable"
                                  ? "Receita"
                                  : "Custo"}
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

function SummaryCard({
  label,
  value,
  negative = false,
}: {
  label: string;
  value: string;
  negative?: boolean;
}) {
  return (
    <Card>
      <CardContent className="pt-5">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">
          {label}
        </p>
        <p
          className={`mt-1 text-xl font-semibold tabular-nums ${
            negative ? "text-red-700" : ""
          }`}
        >
          {value}
        </p>
      </CardContent>
    </Card>
  );
}
