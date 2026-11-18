"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { HeartPulse, RefreshCw } from "lucide-react";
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
  INSEMINATION_METHOD_LABELS,
  INSEMINATION_METHOD_OPTIONS,
  REPRO_KIND_LABELS,
  REPRO_KIND_OPTIONS,
} from "@/lib/repro";
import {
  getOfflineDb,
  type LocalAnimal,
  type LocalFarm,
  type LocalReproEvent,
  type ReproKind,
} from "@/lib/offline/db";
import {
  getSyncSnapshot,
  recordReproduction,
  syncNow,
  type SyncSnapshot,
} from "@/lib/offline/sync";

type ReproData = {
  farms: LocalFarm[];
  animals: LocalAnimal[];
  events: LocalReproEvent[];
  snapshot: SyncSnapshot;
};

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function ReproductionClient() {
  const [data, setData] = useState<ReproData | null>(null);
  const [farmId, setFarmId] = useState("");
  const [animalId, setAnimalId] = useState("");
  const [kind, setKind] = useState<ReproKind>("insemination");
  const [method, setMethod] = useState<string>("iatf");
  const [result, setResult] = useState<"pregnant" | "open">("pregnant");
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const db = getOfflineDb();
    const [farms, animals, events, snapshot] = await Promise.all([
      db.farms.orderBy("name").toArray(),
      db.animals.toArray(),
      db.reproductionEvents
        .orderBy("occurred_at")
        .reverse()
        .limit(30)
        .toArray(),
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

    const females = (data?.animals ?? []).filter(
      (animal) => animal.farm_id === farmId && animal.sex === "female",
    );
    const selected =
      females.find((animal) => animal.id === animalId) ?? females[0];

    if (!selected) {
      setError("Cadastre uma fêmea no rebanho antes de registrar reprodução.");
      return;
    }

    setBusy(true);
    try {
      await recordReproduction({
        farmId: selected.farm_id,
        animalId: selected.id,
        kind,
        occurredAt: new Date(`${date}T12:00:00`).toISOString(),
        method: kind === "insemination" ? method : null,
        result: kind === "pregnancy_check" ? result : null,
        notes: notes || null,
      });
      setNotes("");
      setMessage("Evento reprodutivo registrado neste aparelho.");
      await load();
    } catch {
      setError("Não foi possível salvar o evento reprodutivo.");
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
          Carregando a reprodução deste aparelho…
        </CardContent>
      </Card>
    );
  }

  const farmNames = new Map(data.farms.map((farm) => [farm.id, farm.name]));
  const animalTags = new Map(
    data.animals.map((animal) => [animal.id, animal.tag]),
  );
  const females = data.animals.filter(
    (animal) => animal.farm_id === farmId && animal.sex === "female",
  );
  const selectedAnimal =
    females.find((animal) => animal.id === animalId) ?? females[0];

  return (
    <div className="grid gap-5 lg:grid-cols-[0.95fr_1.05fr]">
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Registrar evento</CardTitle>
            <CardDescription>
              Cio, inseminação, diagnóstico, parto ou aborto.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {females.length === 0 ? (
              <Alert tone="info">
                Nenhuma fêmea disponível nesta fazenda. Cadastre no Rebanho e
                sincronize.
              </Alert>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Fazenda" htmlFor="reproFarm" required>
                    <Select
                      id="reproFarm"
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

                  <Field label="Matriz" htmlFor="reproAnimal" required>
                    <Select
                      id="reproAnimal"
                      value={selectedAnimal?.id ?? ""}
                      onChange={(event) => setAnimalId(event.target.value)}
                    >
                      {females.map((animal) => (
                        <option key={animal.id} value={animal.id}>
                          Brinco {animal.tag}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Evento" htmlFor="reproKind" required>
                    <Select
                      id="reproKind"
                      value={kind}
                      onChange={(event) =>
                        setKind(event.target.value as ReproKind)
                      }
                    >
                      {REPRO_KIND_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {REPRO_KIND_LABELS[option]}
                        </option>
                      ))}
                    </Select>
                  </Field>

                  <Field label="Data" htmlFor="reproDate" required>
                    <Input
                      id="reproDate"
                      type="date"
                      value={date}
                      onChange={(event) => setDate(event.target.value)}
                    />
                  </Field>
                </div>

                {kind === "insemination" ? (
                  <Field label="Método" htmlFor="reproMethod" required>
                    <Select
                      id="reproMethod"
                      value={method}
                      onChange={(event) => setMethod(event.target.value)}
                    >
                      {INSEMINATION_METHOD_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {INSEMINATION_METHOD_LABELS[option]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}

                {kind === "pregnancy_check" ? (
                  <Field label="Resultado" htmlFor="reproResult" required>
                    <Select
                      id="reproResult"
                      value={result}
                      onChange={(event) =>
                        setResult(event.target.value as "pregnant" | "open")
                      }
                    >
                      <option value="pregnant">Prenhe</option>
                      <option value="open">Vazia</option>
                    </Select>
                  </Field>
                ) : null}

                <Field label="Observações" htmlFor="reproNotes">
                  <Textarea
                    id="reproNotes"
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    placeholder="Touro, sêmen, protocolo…"
                    maxLength={1000}
                  />
                </Field>

                {error ? <Alert tone="error">{error}</Alert> : null}
                {message ? <Alert tone="success">{message}</Alert> : null}

                <Button type="submit" disabled={busy} className="w-full">
                  <HeartPulse className="size-4" aria-hidden />
                  {busy ? "Salvando…" : "Registrar evento"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-2 pt-5">
            <div className="text-xs text-muted">
              {data.events.length} evento(s) · {data.snapshot.pending}{" "}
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
          <CardTitle>Últimos eventos</CardTitle>
          <CardDescription>
            Histórico reprodutivo por matriz, mesmo antes de sincronizar.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.events.length === 0 ? (
            <EmptyState
              title="Nenhum evento reprodutivo"
              description="Cio, IATF, diagnóstico e parto aparecem aqui."
              className="px-3 py-8"
            />
          ) : (
            <ul className="divide-y divide-line">
              {data.events.map((event) => (
                <li
                  key={event.id}
                  className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      {REPRO_KIND_LABELS[event.kind]}
                      {event.method
                        ? ` · ${
                            INSEMINATION_METHOD_LABELS[event.method] ??
                            event.method
                          }`
                        : ""}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      Brinco {animalTags.get(event.animal_id) ?? "—"} ·{" "}
                      {farmNames.get(event.farm_id) ?? "Fazenda"}
                    </p>
                    {event.notes ? (
                      <p className="mt-1 text-xs text-muted">{event.notes}</p>
                    ) : null}
                  </div>

                  <div className="flex flex-col items-end gap-1">
                    {event.result ? (
                      <Badge
                        tone={event.result === "pregnant" ? "success" : "neutral"}
                      >
                        {event.result === "pregnant" ? "Prenhe" : "Vazia"}
                      </Badge>
                    ) : null}
                    <Badge tone="neutral">
                      {formatDate(event.occurred_at)}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
