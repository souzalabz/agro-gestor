"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { RefreshCw, Wrench } from "lucide-react";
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
import { formatCents } from "@/lib/finance";
import { fleetSummary } from "@/lib/fleet";
import { formatDate } from "@/lib/format";
import {
  getOfflineDb,
  type LocalFarm,
  type LocalMachine,
  type LocalMachineLog,
  type MachineKind,
  type MachineLogKind,
} from "@/lib/offline/db";
import {
  getSyncSnapshot,
  recordMachine,
  recordMachineLog,
  syncNow,
  type SyncSnapshot,
} from "@/lib/offline/sync";

type FleetData = {
  farms: LocalFarm[];
  machines: LocalMachine[];
  logs: LocalMachineLog[];
  snapshot: SyncSnapshot;
};

const MACHINE_KINDS: Record<MachineKind, string> = {
  tractor: "Trator",
  truck: "Caminhão",
  implement: "Implemento",
  other: "Outro",
};

const LOG_KINDS: Record<MachineLogKind, string> = {
  fuel: "Combustível",
  maintenance: "Manutenção",
  service: "Serviço",
  other: "Outro",
};

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    "0",
  )}-${String(now.getDate()).padStart(2, "0")}`;
}

function parseNumber(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  const normalized = trimmed.includes(",")
    ? trimmed.replace(/\./g, "").replace(",", ".")
    : trimmed;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseCents(value: string): number | null {
  const parsed = parseNumber(value);
  if (parsed === null) return null;
  if (parsed < 0) return null;
  return Math.round(parsed * 100);
}

function formatHours(value: number): string {
  return `${value.toLocaleString("pt-BR", {
    maximumFractionDigits: 1,
  })} h`;
}

export function FleetClient({ canManage }: { canManage: boolean }) {
  const [data, setData] = useState<FleetData | null>(null);

  const [farmId, setFarmId] = useState("");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<MachineKind>("tractor");
  const [initialHour, setInitialHour] = useState("");
  const [currentHour, setCurrentHour] = useState("");
  const [intervalHours, setIntervalHours] = useState("");
  const [notes, setNotes] = useState("");
  const [machineMessage, setMachineMessage] = useState<string | null>(null);
  const [machineError, setMachineError] = useState<string | null>(null);
  const [machineBusy, setMachineBusy] = useState(false);

  const [machineId, setMachineId] = useState("");
  const [logKind, setLogKind] = useState<MachineLogKind>("fuel");
  const [logDate, setLogDate] = useState(today());
  const [logHour, setLogHour] = useState("");
  const [quantity, setQuantity] = useState("");
  const [cost, setCost] = useState("");
  const [description, setDescription] = useState("");
  const [logMessage, setLogMessage] = useState<string | null>(null);
  const [logError, setLogError] = useState<string | null>(null);
  const [logBusy, setLogBusy] = useState(false);

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const db = getOfflineDb();
    const [farms, machines, logs, snapshot] = await Promise.all([
      db.farms.orderBy("name").toArray(),
      db.machines.orderBy("name").toArray(),
      db.machineLogs.toArray(),
      getSyncSnapshot(),
    ]);

    setData({ farms, machines, logs, snapshot });
    setFarmId((current) => current || farms[0]?.id || "");
    setMachineId((current) => current || machines[0]?.id || "");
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

  const summary = useMemo(
    () => fleetSummary(data?.machines ?? [], data?.logs ?? []),
    [data],
  );

  const farmNames = useMemo(
    () => new Map((data?.farms ?? []).map((farm) => [farm.id, farm.name])),
    [data],
  );

  async function handleMachine(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMachineMessage(null);
    setMachineError(null);

    if (!farmId) {
      setMachineError("Escolha a fazenda.");
      return;
    }
    if (name.trim().length === 0) {
      setMachineError("Informe o nome da máquina.");
      return;
    }

    const initial = parseNumber(initialHour) ?? 0;
    const current = parseNumber(currentHour) ?? initial;
    const interval = intervalHours.trim()
      ? parseNumber(intervalHours)
      : null;

    if (initial < 0 || current < 0) {
      setMachineError("Horímetro não pode ser negativo.");
      return;
    }
    if (interval !== null && interval <= 0) {
      setMachineError("Intervalo de preventiva inválido.");
      return;
    }

    setMachineBusy(true);
    try {
      await recordMachine({
        farmId,
        name,
        kind,
        initialHourMeter: initial,
        hourMeter: Math.max(initial, current),
        serviceIntervalHours: interval,
        notes: notes || null,
      });
      setName("");
      setInitialHour("");
      setCurrentHour("");
      setIntervalHours("");
      setNotes("");
      setMachineMessage("Máquina cadastrada neste aparelho.");
      await load();
    } catch {
      setMachineError("Não foi possível cadastrar a máquina.");
    } finally {
      setMachineBusy(false);
    }
  }

  async function handleLog(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLogMessage(null);
    setLogError(null);

    const machine = data?.machines.find((item) => item.id === machineId);
    const hour = parseNumber(logHour);
    const quantityValue = quantity.trim() ? parseNumber(quantity) : null;
    const costCents = cost.trim() ? parseCents(cost) : 0;

    if (!machine) {
      setLogError("Escolha a máquina.");
      return;
    }
    if (hour === null || hour < 0) {
      setLogError("Informe o horímetro.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(logDate)) {
      setLogError("Informe a data.");
      return;
    }
    if (quantityValue !== null && quantityValue < 0) {
      setLogError("Quantidade inválida.");
      return;
    }
    if (costCents === null) {
      setLogError("Custo inválido.");
      return;
    }

    setLogBusy(true);
    try {
      await recordMachineLog({
        farmId: machine.farm_id,
        machineId: machine.id,
        kind: logKind,
        occurredAt: new Date(`${logDate}T12:00:00`).toISOString(),
        hourMeter: hour,
        quantity: logKind === "fuel" ? quantityValue : null,
        costCents,
        description: description || null,
      });
      setLogHour("");
      setQuantity("");
      setCost("");
      setDescription("");
      setLogMessage("Apontamento registrado neste aparelho.");
      await load();
    } catch {
      setLogError("Não foi possível registrar o apontamento.");
    } finally {
      setLogBusy(false);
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
          Carregando a frota deste aparelho…
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Máquinas" value={String(summary.machines.length)} hint="ativas e arquivadas" />
        <SummaryCard
          label="Preventiva vencida"
          value={String(summary.dueCount)}
          hint="pelo horímetro"
          danger={summary.dueCount > 0}
        />
        <SummaryCard
          label="Custo total"
          value={formatCents(summary.totalCostCents)}
          hint="combustível e manutenção"
        />
        <SummaryCard
          label="Custo por hora"
          value={
            summary.costPerHourCents === null
              ? "—"
              : `${formatCents(summary.costPerHourCents)}/h`
          }
          hint="média da frota"
        />
      </div>

      {canManage ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Nova máquina</CardTitle>
              <CardDescription>
                Horímetro inicial e intervalo de preventiva em horas.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleMachine} className="space-y-3">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Fazenda" htmlFor="machineFarm" required>
                    <Select
                      id="machineFarm"
                      value={farmId}
                      onChange={(event) => setFarmId(event.target.value)}
                    >
                      {data.farms.map((farm) => (
                        <option key={farm.id} value={farm.id}>
                          {farm.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Tipo" htmlFor="machineKind" required>
                    <Select
                      id="machineKind"
                      value={kind}
                      onChange={(event) =>
                        setKind(event.target.value as MachineKind)
                      }
                    >
                      {(Object.keys(MACHINE_KINDS) as MachineKind[]).map(
                        (option) => (
                          <option key={option} value={option}>
                            {MACHINE_KINDS[option]}
                          </option>
                        ),
                      )}
                    </Select>
                  </Field>
                </div>

                <Field label="Nome" htmlFor="machineName" required>
                  <Input
                    id="machineName"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Ex.: Trator John Deere"
                    maxLength={120}
                  />
                </Field>

                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Horímetro inicial" htmlFor="initialHour">
                    <Input
                      id="initialHour"
                      inputMode="decimal"
                      value={initialHour}
                      onChange={(event) => setInitialHour(event.target.value)}
                      placeholder="0"
                    />
                  </Field>
                  <Field label="Horímetro atual" htmlFor="currentHour">
                    <Input
                      id="currentHour"
                      inputMode="decimal"
                      value={currentHour}
                      onChange={(event) => setCurrentHour(event.target.value)}
                      placeholder="0"
                    />
                  </Field>
                  <Field
                    label="Preventiva a cada (h)"
                    htmlFor="intervalHours"
                    hint="Opcional."
                  >
                    <Input
                      id="intervalHours"
                      inputMode="decimal"
                      value={intervalHours}
                      onChange={(event) => setIntervalHours(event.target.value)}
                      placeholder="250"
                    />
                  </Field>
                </div>

                <Field label="Observações" htmlFor="machineNotes">
                  <Textarea
                    id="machineNotes"
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    placeholder="Modelo, ano, patrimônio…"
                    maxLength={1000}
                  />
                </Field>

                {machineError ? (
                  <Alert tone="error">{machineError}</Alert>
                ) : null}
                {machineMessage ? (
                  <Alert tone="success">{machineMessage}</Alert>
                ) : null}

                <Button type="submit" disabled={machineBusy}>
                  <Wrench className="size-4" aria-hidden />
                  {machineBusy ? "Salvando…" : "Cadastrar máquina"}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Apontar uso ou manutenção</CardTitle>
              <CardDescription>
                Combustível, serviço ou manutenção com horímetro e custo.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data.machines.length === 0 ? (
                <Alert tone="info">
                  Cadastre uma máquina para começar os apontamentos.
                </Alert>
              ) : (
                <form onSubmit={handleLog} className="space-y-3">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Máquina" htmlFor="logMachine" required>
                      <Select
                        id="logMachine"
                        value={machineId}
                        onChange={(event) => setMachineId(event.target.value)}
                      >
                        {data.machines.map((machine) => (
                          <option key={machine.id} value={machine.id}>
                            {machine.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="Tipo" htmlFor="logKind" required>
                      <Select
                        id="logKind"
                        value={logKind}
                        onChange={(event) =>
                          setLogKind(event.target.value as MachineLogKind)
                        }
                      >
                        {(Object.keys(LOG_KINDS) as MachineLogKind[]).map(
                          (option) => (
                            <option key={option} value={option}>
                              {LOG_KINDS[option]}
                            </option>
                          ),
                        )}
                      </Select>
                    </Field>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Data" htmlFor="logDate" required>
                      <Input
                        id="logDate"
                        type="date"
                        value={logDate}
                        onChange={(event) => setLogDate(event.target.value)}
                      />
                    </Field>
                    <Field label="Horímetro (h)" htmlFor="logHour" required>
                      <Input
                        id="logHour"
                        inputMode="decimal"
                        value={logHour}
                        onChange={(event) => setLogHour(event.target.value)}
                        placeholder="Ex.: 420"
                      />
                    </Field>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      label={logKind === "fuel" ? "Litros" : "Quantidade"}
                      htmlFor="logQuantity"
                      hint={logKind === "fuel" ? "Opcional." : "Opcional."}
                    >
                      <Input
                        id="logQuantity"
                        inputMode="decimal"
                        value={quantity}
                        onChange={(event) => setQuantity(event.target.value)}
                        placeholder="Ex.: 80"
                      />
                    </Field>
                    <Field label="Custo (R$)" htmlFor="logCost">
                      <Input
                        id="logCost"
                        inputMode="decimal"
                        value={cost}
                        onChange={(event) => setCost(event.target.value)}
                        placeholder="0,00"
                      />
                    </Field>
                  </div>

                  <Field label="Descrição" htmlFor="logDescription">
                    <Input
                      id="logDescription"
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      placeholder="Ex.: troca de óleo e filtros"
                      maxLength={300}
                    />
                  </Field>

                  {logError ? <Alert tone="error">{logError}</Alert> : null}
                  {logMessage ? (
                    <Alert tone="success">{logMessage}</Alert>
                  ) : null}

                  <Button type="submit" variant="secondary" disabled={logBusy}>
                    {logBusy ? "Salvando…" : "Registrar apontamento"}
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      ) : (
        <Alert tone="info">
          Seu papel permite consultar a frota, mas não cadastrar máquinas ou
          apontamentos.
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Máquinas</CardTitle>
          <CardDescription>
            Custo por hora, preventiva e histórico de cada máquina.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {summary.machines.length === 0 ? (
            <EmptyState
              title="Nenhuma máquina cadastrada"
              description="Cadastre trator, caminhão ou implemento para acompanhar horímetro e custo."
              className="px-3 py-8"
            />
          ) : (
            <ul className="divide-y divide-line">
              {summary.machines.map((machine) => {
                const machineRecord = data.machines.find(
                  (item) => item.id === machine.machineId,
                );
                const logs = data.logs
                  .filter((log) => log.machine_id === machine.machineId)
                  .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
                const expanded = expandedId === machine.machineId;

                return (
                  <li key={machine.machineId} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {machine.name}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          {MACHINE_KINDS[machine.kind as MachineKind] ??
                            machine.kind}{" "}
                          ·{" "}
                          {farmNames.get(machine.farmId) ?? "Fazenda"} ·{" "}
                          {formatHours(machine.currentHour)}
                        </p>
                        <p className="mt-1 text-[11px] text-muted">
                          {machine.hoursWorked.toLocaleString("pt-BR", {
                            maximumFractionDigits: 1,
                          })}{" "}
                          h trabalhadas · {logs.length} apontamento(s)
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm font-medium tabular-nums">
                          {machine.costPerHourCents === null
                            ? "—"
                            : `${formatCents(machine.costPerHourCents)}/h`}
                        </p>
                        <Badge
                          tone={
                            machine.serviceDue
                              ? "danger"
                              : machine.nextServiceHour === null
                                ? "neutral"
                                : "accent"
                          }
                          className="mt-1"
                        >
                          {machine.serviceDue
                            ? "Preventiva vencida"
                            : machine.dueInHours === null
                              ? "Sem plano"
                              : `Próxima em ${Math.max(
                                  0,
                                  Math.round(machine.dueInHours),
                                )} h`}
                        </Badge>
                      </div>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-xs text-muted">
                        Custo total {formatCents(machine.totalCostCents)} ·{" "}
                        {machine.fuelLiters.toLocaleString("pt-BR", {
                          maximumFractionDigits: 1,
                        })}{" "}
                        L
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={logs.length === 0}
                        onClick={() =>
                          setExpandedId(expanded ? null : machine.machineId)
                        }
                      >
                        {expanded ? "Ocultar histórico" : "Ver histórico"}
                      </Button>
                    </div>

                    {expanded ? (
                      <ul className="mt-2 space-y-1 rounded-lg border border-line bg-canvas p-3">
                        {logs.map((log) => (
                          <li
                            key={log.id}
                            className="flex items-start justify-between gap-3 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium">
                                {LOG_KINDS[log.kind] ?? log.kind}
                                {log.description
                                  ? ` · ${log.description}`
                                  : ""}
                              </p>
                              <p className="text-muted">
                                {formatDate(log.occurred_at)} ·{" "}
                                {formatHours(Number(log.hour_meter))}
                                {log.quantity
                                  ? ` · ${Number(log.quantity).toLocaleString(
                                      "pt-BR",
                                      { maximumFractionDigits: 2 },
                                    )} ${log.kind === "fuel" ? "L" : "un"}`
                                  : ""}
                              </p>
                            </div>
                            <p className="shrink-0 tabular-nums">
                              {formatCents(log.cost_cents)}
                            </p>
                          </li>
                        ))}
                      </ul>
                    ) : null}

                    {machineRecord?.notes ? (
                      <p className="mt-1 text-xs text-muted">
                        {machineRecord.notes}
                      </p>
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
            {data.machines.length} máquina(s) · {data.logs.length} apontamento(s)
            · {data.snapshot.pending} pendente(s)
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
  hint,
  danger = false,
}: {
  label: string;
  value: string;
  hint?: string;
  danger?: boolean;
}) {
  return (
    <Card>
      <CardContent className="pt-5">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">
          {label}
        </p>
        <p
          className={`mt-1 text-xl font-semibold tabular-nums ${
            danger ? "text-red-700" : ""
          }`}
        >
          {value}
        </p>
        {hint ? <p className="mt-0.5 text-xs text-muted">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}
