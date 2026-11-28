"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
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
import { StatCard } from "@/components/page-header";
import { QuickActions } from "@/components/dashboard/quick-actions";
import {
  activeWithdrawals,
  seasonSummaries,
  staleWeighingAnimals,
  stockAlerts,
} from "@/lib/dashboard";
import { fleetSummary } from "@/lib/fleet";
import { formatCents, summarizeFinance } from "@/lib/finance";
import { formatArea, formatDate, relativeTime } from "@/lib/format";
import { dueReportSchedules } from "@/lib/report-schedule";
import { dueVaccinations } from "@/lib/vaccination";
import { alertsWhatsAppMessage, whatsappLink } from "@/lib/whatsapp";
import {
  getOfflineDb,
  type LocalAnimal,
  type LocalFarm,
  type LocalField,
  type LocalFinanceEntry,
  type LocalHarvest,
  type LocalHealthEvent,
  type LocalHealthSchedule,
  type LocalItem,
  type LocalLot,
  type LocalMachine,
  type LocalMachineLog,
  type LocalReportSchedule,
  type LocalStockMovement,
  type LocalWeighing,
} from "@/lib/offline/db";
import {
  getSyncSnapshot,
  syncNow,
  type SyncSnapshot,
} from "@/lib/offline/sync";

type DashboardData = {
  farms: LocalFarm[];
  fields: LocalField[];
  lots: LocalLot[];
  animals: LocalAnimal[];
  weighings: LocalWeighing[];
  items: LocalItem[];
  movements: LocalStockMovement[];
  healthEvents: LocalHealthEvent[];
  healthSchedules: LocalHealthSchedule[];
  harvests: LocalHarvest[];
  entries: LocalFinanceEntry[];
  machines: LocalMachine[];
  machineLogs: LocalMachineLog[];
  reportSchedules: LocalReportSchedule[];
  snapshot: SyncSnapshot;
};

type AlertItem = {
  key: string;
  tone: "error" | "info" | "success";
  title: string;
  detail: string;
  href: string;
};

function formatQuantity(value: number): string {
  return value.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

export function OperationDashboard({
  orgName,
  canViewFinance,
}: {
  orgName: string;
  canViewFinance: boolean;
}) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const db = getOfflineDb();
    const [
      farms,
      fields,
      lots,
      animals,
      weighings,
      items,
      movements,
      healthEvents,
      healthSchedules,
      harvests,
      entries,
      machines,
      machineLogs,
      reportSchedules,
      snapshot,
    ] = await Promise.all([
      db.farms.orderBy("name").toArray(),
      db.fields.toArray(),
      db.lots.orderBy("name").toArray(),
      db.animals.toArray(),
      db.weighings.toArray(),
      db.items.orderBy("name").toArray(),
      db.stockMovements.toArray(),
      db.healthEvents.toArray(),
      db.healthSchedules.toArray(),
      db.harvests.toArray(),
      canViewFinance
        ? db.financeEntries.toArray()
        : Promise.resolve([] as LocalFinanceEntry[]),
      db.machines.orderBy("name").toArray(),
      db.machineLogs.toArray(),
      db.reportSchedules.toArray(),
      getSyncSnapshot(),
    ]);

    setData({
      farms,
      fields,
      lots,
      animals,
      weighings,
      items,
      movements,
      healthEvents,
      healthSchedules,
      harvests,
      entries,
      machines,
      machineLogs,
      reportSchedules,
      snapshot,
    });
  }, [canViewFinance]);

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

  const derived = useMemo(() => {
    if (!data) return null;

    const activeAnimals = data.animals.filter(
      (animal) => animal.status !== "sold" && animal.status !== "dead",
    );
    const animalById = new Map(data.animals.map((animal) => [animal.id, animal]));
    const withdrawals = activeWithdrawals(
      data.healthEvents,
      data.animals,
      data.lots,
    );
    const lowStock = stockAlerts(data.items, data.movements);
    const stale = staleWeighingAnimals(activeAnimals, data.weighings);
    const seasons = seasonSummaries(data.harvests);
    const finance = summarizeFinance(data.entries);
    const fleet = fleetSummary(data.machines, data.machineLogs);
    const vaccinations = dueVaccinations(
      data.healthSchedules,
      data.healthEvents,
      data.animals,
    );
    const overdueVaccinations = vaccinations.filter(
      (status) => status.overdue,
    );
    const reportSchedules = dueReportSchedules(data.reportSchedules);
    const overdueCount = data.entries.filter(
      (entry) => entry.status === "open" && entry.due_date < today(),
    ).length;

    const alerts: AlertItem[] = [];

    if (data.snapshot.error) {
      alerts.push({
        key: "sync-error",
        tone: "error",
        title: "Sincronização com erro",
        detail: data.snapshot.error,
        href: "/diario",
      });
    } else if (data.snapshot.lastSyncAt) {
      const last = new Date(data.snapshot.lastSyncAt).getTime();
      if (Number.isFinite(last) && Date.now() - last > 24 * 60 * 60 * 1000) {
        alerts.push({
          key: "sync-stale",
          tone: "info",
          title: "Sem sincronizar há mais de um dia",
          detail: `Última sincronização ${relativeTime(
            data.snapshot.lastSyncAt,
          )}.`,
          href: "/diario",
        });
      }
    }

    for (const withdrawal of withdrawals.slice(0, 5)) {
      alerts.push({
        key: `withdrawal-${withdrawal.eventId}`,
        tone: "info",
        title: `Carência: ${withdrawal.product}`,
        detail: `${withdrawal.animalTag ?? withdrawal.lotName ?? "Rebanho"} · libera em ${formatDate(
          withdrawal.releaseAt,
        )} (${withdrawal.daysLeft} dia(s)).`,
        href: "/sanidade",
      });
    }

    for (const alert of lowStock.slice(0, 5)) {
      alerts.push({
        key: `stock-${alert.itemId}`,
        tone: "info",
        title: `Estoque baixo: ${alert.itemName}`,
        detail: `Saldo ${formatQuantity(alert.balance)} ${alert.unit} · mínimo ${formatQuantity(
          alert.minStock,
        )} ${alert.unit}.`,
        href: "/estoque",
      });
    }

    if (stale.length > 0) {
      alerts.push({
        key: "stale-weighing",
        tone: "info",
        title: `${stale.length} animal(is) sem pesagem há 90 dias`,
        detail: `Ex.: ${stale
          .slice(0, 3)
          .map((animal) => animal.tag)
          .join(", ")}.`,
        href: "/rebanho",
      });
    }

    if (canViewFinance && finance.overdueCents > 0) {
      alerts.push({
        key: "finance-overdue",
        tone: "error",
        title: `${formatCents(finance.overdueCents)} vencidos no financeiro`,
        detail: `${overdueCount} conta(s) em aberto fora do prazo.`,
        href: "/financeiro",
      });
    }

    if (fleet.dueCount > 0) {
      alerts.push({
        key: "fleet-preventive",
        tone: "error",
        title: `${fleet.dueCount} máquina(s) com preventiva vencida`,
        detail:
          fleet.machines
            .filter((machine) => machine.serviceDue)
            .slice(0, 3)
            .map((machine) => machine.name)
            .join(", ") + ".",
        href: "/frota",
      });
    }

    if (overdueVaccinations.length > 0) {
      alerts.push({
        key: "vaccination-overdue",
        tone: "error",
        title: `${overdueVaccinations.length} vacinação(ões) vencida(s)`,
        detail:
          overdueVaccinations
            .slice(0, 3)
            .map((status) => status.product)
            .join(", ") + ".",
        href: "/sanidade",
      });
    } else if (vaccinations.length > 0) {
      alerts.push({
        key: "vaccination-soon",
        tone: "info",
        title: `${vaccinations.length} vacinação(ões) nos próximos 30 dias`,
        detail:
          vaccinations
            .slice(0, 3)
            .map(
              (status) =>
                `${status.product} em ${formatDate(`${status.nextDueAt}T12:00:00`)}`,
            )
            .join(", ") + ".",
        href: "/sanidade",
      });
    }

    if (reportSchedules.length > 0) {
      alerts.push({
        key: "report-schedules",
        tone: "info",
        title: `${reportSchedules.length} relatório(s) agendado(s) para gerar`,
        detail: `Próximo: ${formatDate(
          `${reportSchedules[0].next_run_at}T12:00:00`,
        )}.`,
        href: "/relatorios",
      });
    }

    const areaHa = data.fields.reduce(
      (total, field) => total + (Number(field.area_ha) || 0),
      0,
    );

    const farmRows = data.farms.map((farm) => {
      const animals = activeAnimals.filter(
        (animal) => animal.farm_id === farm.id,
      );
      const fields = data.fields.filter((field) => field.farm_id === farm.id);
      const lots = data.lots.filter((lot) => lot.farm_id === farm.id);
      const farmWithdrawals = withdrawals.filter(
        (withdrawal) =>
          withdrawal.animalId &&
          animalById.get(withdrawal.animalId)?.farm_id === farm.id,
      );
      const farmStale = stale.filter(
        (item) => animalById.get(item.animalId)?.farm_id === farm.id,
      );
      const farmServiceDue = fleet.machines.filter(
        (machine) => machine.farmId === farm.id && machine.serviceDue,
      ).length;
      const farmVaccinations = vaccinations.filter(
        (status) => status.farmId === farm.id,
      ).length;
      const area = fields.reduce(
        (total, field) => total + (Number(field.area_ha) || 0),
        0,
      );

      return {
        farm,
        animals: animals.length,
        lots: lots.length,
        fields: fields.length,
        areaHa: area,
        alerts:
          farmWithdrawals.length +
          farmStale.length +
          farmServiceDue +
          farmVaccinations,
      };
    });

    return {
      activeAnimals,
      withdrawals,
      lowStock,
      stale,
      seasons,
      finance,
      fleet,
      vaccinations,
      reportSchedules,
      overdueCount,
      alerts,
      areaHa,
      farmRows,
    };
  }, [data, canViewFinance]);

  async function handleSync() {
    setBusy(true);
    try {
      await syncNow();
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (!data || !derived) {
    return (
      <Card className="mt-6">
        <CardContent className="py-8 text-center text-sm text-muted">
          Calculando a operação deste aparelho…
        </CardContent>
      </Card>
    );
  }

  const latestSeason = derived.seasons[0] ?? null;
  const whatsappHref =
    derived.alerts.length > 0
      ? whatsappLink(
          null,
          alertsWhatsAppMessage(
            orgName,
            derived.alerts.map((alert) => ({
              title: alert.title,
              detail: alert.detail,
            })),
          ),
        )
      : null;

  return (
    <section className="mt-6 space-y-4" aria-labelledby="operacao-agora">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="operacao-agora" className="text-lg font-semibold">
            Operação agora
          </h2>
          <p className="text-sm text-muted">
            Calculado neste aparelho com os dados sincronizados.
          </p>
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
      </div>

      <QuickActions />

      <Card>
        <CardHeader>
          <CardTitle>Atenção hoje</CardTitle>
          <CardDescription>
            Carência, estoque, pesagem, financeiro e sincronização.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {whatsappHref ? (
            <div className="mb-3 flex justify-end">
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink hover:bg-canvas"
              >
                Compartilhar no WhatsApp
              </a>
            </div>
          ) : null}
          {derived.alerts.length === 0 ? (
            <Alert tone="success">
              Nada crítico agora: sem carência ativa, estoque abaixo do mínimo
              ou conta vencida.
            </Alert>
          ) : (
            <ul className="space-y-2">
              {derived.alerts.map((alert) => (
                <li key={alert.key}>
                  <Link
                    href={alert.href}
                    className="flex items-start justify-between gap-3 rounded-lg border border-line bg-surface px-3 py-2.5 text-sm hover:bg-canvas"
                  >
                    <div className="min-w-0">
                      <p className="font-medium">{alert.title}</p>
                      <p className="mt-0.5 text-xs text-muted">
                        {alert.detail}
                      </p>
                    </div>
                    <Badge
                      tone={alert.tone === "error" ? "danger" : "accent"}
                      className="shrink-0"
                    >
                      {alert.href.replace("/", "")}
                    </Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Rebanho"
          value={`${derived.activeAnimals.length}`}
          hint={`${data.lots.length} lote(s)`}
        />
        <StatCard label="Área" value={formatArea(derived.areaHa)} hint="talhões cadastrados" />
        <StatCard
          label="Estoque crítico"
          value={String(derived.lowStock.length)}
          hint={`de ${data.items.length} insumo(s)`}
        />
        {canViewFinance ? (
          <StatCard
            label="Vencido"
            value={formatCents(derived.finance.overdueCents)}
            hint={`${derived.overdueCount} conta(s)`}
          />
        ) : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Por fazenda</CardTitle>
            <CardDescription>
              Rebanho, área e alertas operacionais de cada fazenda.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {derived.farmRows.length === 0 ? (
              <p className="text-sm text-muted">
                Nenhuma fazenda sincronizada neste aparelho.
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {derived.farmRows.map((row) => (
                  <li
                    key={row.farm.id}
                    className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {row.farm.name}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {row.animals} animal(is) · {row.lots} lote(s) ·{" "}
                        {formatArea(row.areaHa)} em {row.fields} talhão(ões)
                      </p>
                    </div>
                    <Badge tone={row.alerts > 0 ? "accent" : "success"}>
                      {row.alerts > 0
                        ? `${row.alerts} alerta(s)`
                        : "em dia"}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Última safra</CardTitle>
            <CardDescription>
              Área, sacas e produtividade registradas no aparelho.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {latestSeason === null ? (
              <p className="text-sm text-muted">
                Nenhuma colheita registrada ainda.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium">{latestSeason.label}</p>
                  <Badge tone="brand">
                    {latestSeason.productivity === null
                      ? "—"
                      : `${latestSeason.productivity.toLocaleString("pt-BR", {
                          maximumFractionDigits: 1,
                        })} sc/ha`}
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <p className="text-xs text-muted">Área colhida</p>
                    <p className="font-medium">{formatArea(latestSeason.areaHa)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">Sacas</p>
                    <p className="font-medium">
                      {latestSeason.sacas.toLocaleString("pt-BR", {
                        maximumFractionDigits: 0,
                      })}{" "}
                      sc
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">Última colheita</p>
                    <p className="font-medium">
                      {formatDate(latestSeason.harvestedAt)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted">Safras registradas</p>
                    <p className="font-medium">{derived.seasons.length}</p>
                  </div>
                </div>
                <Link
                  href="/colheita"
                  className="text-sm font-medium text-brand-700 hover:text-brand-800"
                >
                  Ver colheita
                </Link>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    "0",
  )}-${String(now.getDate()).padStart(2, "0")}`;
}
