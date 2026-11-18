"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { RefreshCw, Syringe } from "lucide-react";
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
  HEALTH_KIND_LABELS,
  HEALTH_KIND_OPTIONS,
  healthWithdrawalStatus,
} from "@/lib/health";
import {
  getOfflineDb,
  type HealthKind,
  type LocalAnimal,
  type LocalFarm,
  type LocalHealthEvent,
} from "@/lib/offline/db";
import {
  getSyncSnapshot,
  recordHealthEvent,
  syncNow,
  type SyncSnapshot,
} from "@/lib/offline/sync";

type HealthData = {
  farms: LocalFarm[];
  animals: LocalAnimal[];
  events: LocalHealthEvent[];
  snapshot: SyncSnapshot;
};

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function HealthClient() {
  const [data, setData] = useState<HealthData | null>(null);
  const [farmId, setFarmId] = useState("");
  const [animalId, setAnimalId] = useState("");
  const [kind, setKind] = useState<HealthKind>("vaccination");
  const [product, setProduct] = useState("");
  const [dose, setDose] = useState("");
  const [date, setDate] = useState(today());
  const [withdrawalDays, setWithdrawalDays] = useState("");
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const db = getOfflineDb();
    const [farms, animals, events, snapshot] = await Promise.all([
      db.farms.orderBy("name").toArray(),
      db.animals.toArray(),
      db.healthEvents.orderBy("applied_at").reverse().limit(30).toArray(),
      getSyncSnapshot(),
    ]);

    animals.sort((a, b) => a.tag.localeCompare(b.tag, "pt-BR"));
    setData({ farms, animals, events, snapshot });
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

    const animalsForFarm =
      data?.animals.filter((animal) => animal.farm_id === farmId) ?? [];
    const selected =
      animalsForFarm.find((animal) => animal.id === animalId) ??
      animalsForFarm[0];

    if (!selected) {
      setError("Cadastre um animal antes de registrar sanidade.");
      return;
    }
    if (product.trim().length === 0) {
      setError("Informe o produto aplicado.");
      return;
    }

    const days = withdrawalDays.trim() ? Number(withdrawalDays) : 0;
    if (!Number.isFinite(days) || days < 0 || days > 365) {
      setError("Informe uma carência entre 0 e 365 dias.");
      return;
    }

    setBusy(true);
    try {
      await recordHealthEvent({
        farmId: selected.farm_id,
        animalId: selected.id,
        kind,
        product,
        dose: dose || null,
        appliedAt: new Date(`${date}T12:00:00`).toISOString(),
        withdrawalDays: days,
        notes: notes || null,
      });
      setProduct("");
      setDose("");
      setWithdrawalDays("");
      setNotes("");
      setMessage("Sanidade registrada neste aparelho.");
      await load();
    } catch {
      setError("Não foi possível salvar o registro de sanidade.");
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
          Carregando a sanidade deste aparelho…
        </CardContent>
      </Card>
    );
  }

  const farmNames = new Map(data.farms.map((farm) => [farm.id, farm.name]));
  const animalTags = new Map(
    data.animals.map((animal) => [animal.id, animal.tag]),
  );
  const animalsForFarm = data.animals.filter(
    (animal) => animal.farm_id === farmId,
  );
  const selectedAnimal =
    animalsForFarm.find((animal) => animal.id === animalId) ??
    animalsForFarm[0];

  return (
    <div className="grid gap-5 lg:grid-cols-[0.95fr_1.05fr]">
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Registrar sanidade</CardTitle>
            <CardDescription>
              Vacina, vermífugo ou tratamento com prazo de carência.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.animals.length === 0 ? (
              <Alert tone="info">
                Nenhum animal disponível. Cadastre no Rebanho e sincronize antes
                de registrar sanidade.
              </Alert>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Fazenda" htmlFor="healthFarm" required>
                    <Select
                      id="healthFarm"
                      value={farmId}
                      onChange={(event) => {
                        setFarmId(event.target.value);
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

                  <Field label="Animal" htmlFor="healthAnimal" required>
                    <Select
                      id="healthAnimal"
                      value={selectedAnimal?.id ?? ""}
                      onChange={(event) => setAnimalId(event.target.value)}
                    >
                      {animalsForFarm.map((animal) => (
                        <option key={animal.id} value={animal.id}>
                          Brinco {animal.tag}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Tipo" htmlFor="healthKind" required>
                    <Select
                      id="healthKind"
                      value={kind}
                      onChange={(event) =>
                        setKind(event.target.value as HealthKind)
                      }
                    >
                      {HEALTH_KIND_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {HEALTH_KIND_LABELS[option]}
                        </option>
                      ))}
                    </Select>
                  </Field>

                  <Field label="Data da aplicação" htmlFor="healthDate" required>
                    <Input
                      id="healthDate"
                      type="date"
                      value={date}
                      onChange={(event) => setDate(event.target.value)}
                    />
                  </Field>
                </div>

                <Field label="Produto" htmlFor="healthProduct" required>
                  <Input
                    id="healthProduct"
                    value={product}
                    onChange={(event) => setProduct(event.target.value)}
                    placeholder="Ex.: Ivermectina 1%"
                    maxLength={160}
                  />
                </Field>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Dose" htmlFor="healthDose">
                    <Input
                      id="healthDose"
                      value={dose}
                      onChange={(event) => setDose(event.target.value)}
                      placeholder="Ex.: 1 ml/50 kg"
                      maxLength={60}
                    />
                  </Field>

                  <Field
                    label="Carência (dias)"
                    htmlFor="healthWithdrawal"
                    hint="Dias sem venda ou abate."
                  >
                    <Input
                      id="healthWithdrawal"
                      inputMode="numeric"
                      value={withdrawalDays}
                      onChange={(event) =>
                        setWithdrawalDays(event.target.value)
                      }
                      placeholder="Ex.: 35"
                    />
                  </Field>
                </div>

                <Field label="Observações" htmlFor="healthNotes">
                  <Textarea
                    id="healthNotes"
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    placeholder="Lote do produto, via de aplicação…"
                    maxLength={1000}
                  />
                </Field>

                {error ? <Alert tone="error">{error}</Alert> : null}
                {message ? <Alert tone="success">{message}</Alert> : null}

                <Button type="submit" disabled={busy} className="w-full">
                  <Syringe className="size-4" aria-hidden />
                  {busy ? "Salvando…" : "Registrar sanidade"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-2 pt-5">
            <div className="text-xs text-muted">
              {data.events.length} registro(s) · {data.snapshot.pending}{" "}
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

      <Card>
        <CardHeader>
          <CardTitle>Últimos registros</CardTitle>
          <CardDescription>
            Carência calculada no aparelho a partir da data e dos dias.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.events.length === 0 ? (
            <EmptyState
              title="Nenhum registro de sanidade"
              description="Vacinas, vermífugos e tratamentos aparecem aqui, mesmo antes de sincronizar."
              className="px-3 py-8"
            />
          ) : (
            <ul className="divide-y divide-line">
              {data.events.map((event) => {
                const status = healthWithdrawalStatus(
                  event.applied_at,
                  event.withdrawal_days,
                );

                return (
                  <li
                    key={event.id}
                    className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {HEALTH_KIND_LABELS[event.kind]} · {event.product}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        Brinco{" "}
                        {event.animal_id
                          ? animalTags.get(event.animal_id) ?? "—"
                          : "—"}{" "}
                        · {farmNames.get(event.farm_id) ?? "Fazenda"}
                        {event.dose ? ` · ${event.dose}` : ""}
                      </p>
                      <p className="mt-1 text-[11px] text-muted">
                        aplicado em {formatDate(event.applied_at)}
                      </p>
                      {event.notes ? (
                        <p className="mt-1 text-xs text-muted">{event.notes}</p>
                      ) : null}
                    </div>

                    {status.under && status.releaseAt ? (
                      <Badge tone="accent">
                        Carência até {formatDate(status.releaseAt)}
                      </Badge>
                    ) : event.withdrawal_days > 0 ? (
                      <Badge tone="success">Liberado</Badge>
                    ) : (
                      <Badge tone="neutral">Sem carência</Badge>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
