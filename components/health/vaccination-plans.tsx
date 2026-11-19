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
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { formatDueDate } from "@/lib/finance";
import { formatDate } from "@/lib/format";
import {
  getOfflineDb,
  type LocalAnimal,
  type LocalFarm,
  type LocalHealthEvent,
  type LocalHealthSchedule,
  type LocalLot,
} from "@/lib/offline/db";
import {
  archiveHealthSchedule,
  getSyncSnapshot,
  recordHealthSchedule,
  syncNow,
  type SyncSnapshot,
} from "@/lib/offline/sync";
import { vaccinationStatuses } from "@/lib/vaccination";

type VaccinationData = {
  farms: LocalFarm[];
  lots: LocalLot[];
  animals: LocalAnimal[];
  schedules: LocalHealthSchedule[];
  events: LocalHealthEvent[];
  snapshot: SyncSnapshot;
};

type TargetType = "farm" | "lot" | "animal";

function today(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    "0",
  )}-${String(now.getDate()).padStart(2, "0")}`;
}

export function VaccinationPlans({ canManage }: { canManage: boolean }) {
  const [data, setData] = useState<VaccinationData | null>(null);
  const [farmId, setFarmId] = useState("");
  const [target, setTarget] = useState<TargetType>("farm");
  const [lotId, setLotId] = useState("");
  const [animalId, setAnimalId] = useState("");
  const [product, setProduct] = useState("");
  const [intervalDays, setIntervalDays] = useState("365");
  const [firstDue, setFirstDue] = useState(today());
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const load = useCallback(async () => {
    const db = getOfflineDb();
    const [farms, lots, animals, schedules, events, snapshot] =
      await Promise.all([
        db.farms.orderBy("name").toArray(),
        db.lots.orderBy("name").toArray(),
        db.animals.toArray(),
        db.healthSchedules.toArray(),
        db.healthEvents.toArray(),
        getSyncSnapshot(),
      ]);

    setData({ farms, lots, animals, schedules, events, snapshot });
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

  const statuses = useMemo(
    () =>
      vaccinationStatuses(
        data?.schedules ?? [],
        data?.events ?? [],
        data?.animals ?? [],
      ),
    [data],
  );

  const farmNames = useMemo(
    () => new Map((data?.farms ?? []).map((farm) => [farm.id, farm.name])),
    [data],
  );
  const lotNames = useMemo(
    () => new Map((data?.lots ?? []).map((lot) => [lot.id, lot.name])),
    [data],
  );
  const animalById = useMemo(
    () => new Map((data?.animals ?? []).map((animal) => [animal.id, animal])),
    [data],
  );

  const farmLots = (data?.lots ?? []).filter((lot) => lot.farm_id === farmId);
  const farmAnimals = (data?.animals ?? []).filter(
    (animal) => animal.farm_id === farmId,
  );

  const dueCount = statuses.filter((status) => status.dueSoon).length;
  const overdueCount = statuses.filter((status) => status.overdue).length;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setError(null);

    if (!farmId) {
      setError("Escolha a fazenda.");
      return;
    }
    if (product.trim().length === 0) {
      setError("Informe o produto ou a vacina.");
      return;
    }
    const interval = Number(intervalDays.replace(",", "."));
    if (!Number.isFinite(interval) || interval <= 0) {
      setError("Informe o intervalo em dias.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(firstDue)) {
      setError("Informe a primeira data.");
      return;
    }
    if (target === "lot" && !lotId) {
      setError("Escolha o lote.");
      return;
    }
    if (target === "animal" && !animalId) {
      setError("Escolha o animal.");
      return;
    }

    setBusy(true);
    try {
      await recordHealthSchedule({
        farmId,
        lotId: target === "lot" ? lotId : null,
        animalId: target === "animal" ? animalId : null,
        product,
        intervalDays: Math.round(interval),
        firstDueAt: firstDue,
        notes: notes || null,
      });
      setProduct("");
      setNotes("");
      setMessage("Plano de vacinação criado neste aparelho.");
      await load();
    } catch {
      setError("Não foi possível criar o plano.");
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
      <Card className="mt-5">
        <CardContent className="py-8 text-center text-sm text-muted">
          Carregando os planos de vacinação…
        </CardContent>
      </Card>
    );
  }

  return (
    <section className="mt-5 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Vacinação programada</h2>
          <p className="text-sm text-muted">
            O próximo vencimento usa o último evento sanitário com o mesmo
            produto no alvo.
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

      <div className="grid gap-3 sm:grid-cols-3">
        <SmallStat label="Planos ativos" value={String(statuses.length)} />
        <SmallStat
          label="Vencidos"
          value={String(overdueCount)}
          danger={overdueCount > 0}
        />
        <SmallStat
          label="Próximos 30 dias"
          value={String(dueCount)}
          danger={false}
        />
      </div>

      {canManage ? (
        <Card>
          <CardHeader>
            <CardTitle>Novo plano</CardTitle>
            <CardDescription>
              Por fazenda, lote ou animal, com intervalo em dias.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Fazenda" htmlFor="scheduleFarm" required>
                  <Select
                    id="scheduleFarm"
                    value={farmId}
                    onChange={(event) => {
                      setFarmId(event.target.value);
                      setLotId("");
                      setAnimalId("");
                    }}
                  >
                    {data.farms.map((farm) => (
                      <option key={farm.id} value={farm.id}>
                        {farm.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Alvo" htmlFor="scheduleTarget" required>
                  <Select
                    id="scheduleTarget"
                    value={target}
                    onChange={(event) => {
                      setTarget(event.target.value as TargetType);
                      setLotId("");
                      setAnimalId("");
                    }}
                  >
                    <option value="farm">Toda a fazenda</option>
                    <option value="lot">Lote</option>
                    <option value="animal">Animal</option>
                  </Select>
                </Field>
              </div>

              {target === "lot" ? (
                <Field label="Lote" htmlFor="scheduleLot" required>
                  <Select
                    id="scheduleLot"
                    value={lotId}
                    onChange={(event) => setLotId(event.target.value)}
                  >
                    <option value="">Escolha o lote</option>
                    {farmLots.map((lot) => (
                      <option key={lot.id} value={lot.id}>
                        {lot.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : null}

              {target === "animal" ? (
                <Field label="Animal" htmlFor="scheduleAnimal" required>
                  <Select
                    id="scheduleAnimal"
                    value={animalId}
                    onChange={(event) => setAnimalId(event.target.value)}
                  >
                    <option value="">Escolha o animal</option>
                    {farmAnimals.map((animal) => (
                      <option key={animal.id} value={animal.id}>
                        {animal.tag}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Produto / vacina" htmlFor="scheduleProduct" required>
                  <Input
                    id="scheduleProduct"
                    value={product}
                    onChange={(event) => setProduct(event.target.value)}
                    placeholder="Ex.: Vacina Aftosa"
                    maxLength={120}
                  />
                </Field>
                <Field label="Repetir a cada (dias)" htmlFor="scheduleInterval" required>
                  <Input
                    id="scheduleInterval"
                    inputMode="numeric"
                    value={intervalDays}
                    onChange={(event) => setIntervalDays(event.target.value)}
                    placeholder="365"
                  />
                </Field>
              </div>

              <Field label="Primeira data" htmlFor="scheduleFirstDue" required>
                <Input
                  id="scheduleFirstDue"
                  type="date"
                  value={firstDue}
                  onChange={(event) => setFirstDue(event.target.value)}
                />
              </Field>

              <Field label="Observações" htmlFor="scheduleNotes">
                <Textarea
                  id="scheduleNotes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Dose, orientação do veterinário…"
                  maxLength={1000}
                />
              </Field>

              {error ? <Alert tone="error">{error}</Alert> : null}
              {message ? <Alert tone="success">{message}</Alert> : null}

              <Button type="submit" disabled={busy}>
                {busy ? "Salvando…" : "Criar plano"}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : (
        <Alert tone="info">
          Seu papel permite consultar os planos, mas não criar ou desativar.
        </Alert>
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Planos</CardTitle>
              <CardDescription>
                Ordenados pelo próximo vencimento.
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setExpanded((current) => !current)}
            >
              {expanded ? "Recolher" : "Ver detalhes"}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {statuses.length === 0 ? (
            <EmptyState
              title="Nenhum plano ativo"
              description="Crie um plano para receber alerta de vacinação no painel."
              className="px-3 py-8"
            />
          ) : (
            <ul className="divide-y divide-line">
              {statuses.map((status) => {
                const schedule = data.schedules.find(
                  (item) => item.id === status.scheduleId,
                );
                const animalName = status.animalId
                  ? animalById.get(status.animalId)?.tag ?? "Animal"
                  : null;
                const lotName = status.lotId
                  ? lotNames.get(status.lotId) ?? "Lote"
                  : null;
                const targetLabel = animalName
                  ? `Animal ${animalName}`
                  : lotName
                    ? `Lote ${lotName}`
                    : "Toda a fazenda";

                return (
                  <li key={status.scheduleId} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {status.product}
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          {farmNames.get(status.farmId) ?? "Fazenda"} ·{" "}
                          {targetLabel} · a cada{" "}
                          {schedule?.interval_days ?? 0} dias
                        </p>
                        <p className="mt-1 text-[11px] text-muted">
                          Próxima: {formatDueDate(status.nextDueAt)}
                          {status.lastAppliedAt
                            ? ` · última aplicação ${formatDate(
                                status.lastAppliedAt,
                              )}`
                            : " · sem aplicação registrada"}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <Badge
                          tone={
                            status.overdue
                              ? "danger"
                              : status.dueSoon
                                ? "accent"
                                : "success"
                          }
                        >
                          {status.overdue
                            ? `Vencida há ${Math.abs(status.daysUntil)} d`
                            : status.dueSoon
                              ? `Em ${status.daysUntil} d`
                              : "Em dia"}
                        </Badge>
                        {canManage ? (
                          <div className="mt-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={async () => {
                                await archiveHealthSchedule(status.scheduleId);
                                await load();
                              }}
                            >
                              Desativar
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {expanded && schedule?.notes ? (
                      <p className="mt-2 text-xs text-muted">{schedule.notes}</p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

function SmallStat({
  label,
  value,
  danger = false,
}: {
  label: string;
  value: string;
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
      </CardContent>
    </Card>
  );
}
