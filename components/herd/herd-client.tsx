"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { dismissConflictAction } from "@/app/actions/conflicts";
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
import { Field, Input, Select } from "@/components/ui/field";
import { formatDateTime } from "@/lib/format";
import {
  CATEGORY_LABELS,
  CATEGORY_OPTIONS,
  SEX_LABELS,
  gmdBetween,
} from "@/lib/herd";
import {
  getOfflineDb,
  type AnimalCategory,
  type AnimalSex,
  type LocalAnimal,
  type LocalFarm,
  type LocalLot,
  type LocalWeighing,
  type OutboxItem,
} from "@/lib/offline/db";
import {
  discardConflict,
  getSyncSnapshot,
  moveAnimal,
  recordAnimal,
  recordLot,
  recordWeighing,
  retryAnimalConflict,
  syncNow,
  updateAnimal,
  type SyncSnapshot,
} from "@/lib/offline/sync";

type HerdData = {
  farms: LocalFarm[];
  animals: LocalAnimal[];
  lots: LocalLot[];
  weighings: LocalWeighing[];
  conflicts: OutboxItem[];
  pendingAnimalIds: Set<string>;
  failedAnimalIds: Set<string>;
  snapshot: SyncSnapshot;
};

function byAnimal(weighings: LocalWeighing[]): Map<string, LocalWeighing[]> {
  const map = new Map<string, LocalWeighing[]>();
  for (const weighing of weighings) {
    const list = map.get(weighing.animal_id) ?? [];
    list.push(weighing);
    map.set(weighing.animal_id, list);
  }
  for (const list of map.values()) {
    list.sort(
      (a, b) =>
        new Date(b.measured_at).getTime() - new Date(a.measured_at).getTime(),
    );
  }
  return map;
}

export function HerdClient() {
  const [data, setData] = useState<HerdData | null>(null);
  const [farmId, setFarmId] = useState("");
  const [tag, setTag] = useState("");
  const [sex, setSex] = useState<AnimalSex>("female");
  const [category, setCategory] = useState<AnimalCategory>("calf");
  const [birthDate, setBirthDate] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lotFarmId, setLotFarmId] = useState("");
  const [lotName, setLotName] = useState("");
  const [lotMessage, setLotMessage] = useState<string | null>(null);
  const [lotError, setLotError] = useState<string | null>(null);
  const [lotBusy, setLotBusy] = useState(false);

  const load = useCallback(async () => {
    const db = getOfflineDb();
    const [farms, animals, lots, weighings, outbox, snapshot] =
      await Promise.all([
        db.farms.orderBy("name").toArray(),
        db.animals.toArray(),
        db.lots.toArray(),
        db.weighings.toArray(),
        db.outbox.toArray(),
        getSyncSnapshot(),
      ]);

    const pendingAnimalIds = new Set<string>();
    const failedAnimalIds = new Set<string>();

    for (const item of outbox) {
      if (item.entity !== "animal") continue;
      const id = typeof item.payload.id === "string" ? item.payload.id : null;
      if (!id) continue;
      if (item.status === "error") failedAnimalIds.add(id);
      else pendingAnimalIds.add(id);
    }

    setData({
      farms,
      animals: animals.sort((a, b) => a.tag.localeCompare(b.tag, "pt-BR")),
      lots,
      weighings,
      conflicts: outbox.filter(
        (item) =>
          item.entity === "animal_update" &&
          (item.status === "conflict" || item.status === "error"),
      ),
      pendingAnimalIds,
      failedAnimalIds,
      snapshot,
    });
    setFarmId((current) => current || farms[0]?.id || "");
    setLotFarmId((current) => current || farms[0]?.id || "");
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

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setError(null);

    if (!farmId) {
      setError("Escolha a fazenda do animal.");
      return;
    }
    if (tag.trim().length === 0) {
      setError("Informe o brinco do animal.");
      return;
    }

    setBusy(true);
    try {
      await recordAnimal({
        farmId,
        tag: tag.trim(),
        sex,
        category,
        birthDate: birthDate || null,
      });
      setTag("");
      setBirthDate("");
      setMessage("Animal salvo neste aparelho. Vai sincronizar sozinho.");
      await load();
    } catch {
      setError("Não foi possível salvar o animal neste aparelho.");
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

  const [conflictBusy, setConflictBusy] = useState(false);

  async function handleRetryConflict(seq: number) {
    setConflictBusy(true);
    try {
      await retryAnimalConflict(seq);
      await load();
    } finally {
      setConflictBusy(false);
    }
  }

  async function handleDiscardConflict(seq: number) {
    setConflictBusy(true);
    try {
      const conflictId = await discardConflict(seq);
      if (conflictId) {
        try {
          await dismissConflictAction(conflictId);
        } catch {
          // Sem rede: o conflito do servidor fica para revisão do escritório.
        }
      }
      await load();
    } finally {
      setConflictBusy(false);
    }
  }

  async function handleCreateLot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLotMessage(null);
    setLotError(null);

    if (!lotFarmId) {
      setLotError("Escolha a fazenda do lote.");
      return;
    }
    if (lotName.trim().length === 0) {
      setLotError("Informe o nome do lote.");
      return;
    }

    setLotBusy(true);
    try {
      await recordLot({ farmId: lotFarmId, name: lotName.trim() });
      setLotName("");
      setLotMessage("Lote salvo neste aparelho. Vai sincronizar sozinho.");
      await load();
    } catch {
      setLotError("Não foi possível salvar o lote.");
    } finally {
      setLotBusy(false);
    }
  }

  if (!data) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted">
          Carregando o rebanho deste aparelho…
        </CardContent>
      </Card>
    );
  }

  const farmNames = new Map(data.farms.map((farm) => [farm.id, farm.name]));
  const lotNames = new Map(data.lots.map((lot) => [lot.id, lot.name]));
  const weighings = byAnimal(data.weighings);

  return (
    <div className="grid gap-5 lg:grid-cols-[0.95fr_1.05fr]">
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Novo animal</CardTitle>
            <CardDescription>
              O brinco é a identidade do animal na fazenda. Funciona offline.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.farms.length === 0 ? (
              <Alert tone="info">
                Nenhuma fazenda disponível offline. Conecte-se e sincronize
                antes de cadastrar animais.
              </Alert>
            ) : (
              <form onSubmit={handleCreate} className="space-y-4">
                <Field label="Fazenda" htmlFor="animalFarm" required>
                  <Select
                    id="animalFarm"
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

                <Field label="Brinco" htmlFor="tag" required>
                  <Input
                    id="tag"
                    value={tag}
                    onChange={(event) => setTag(event.target.value)}
                    placeholder="Ex.: 1042"
                    maxLength={40}
                  />
                </Field>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Sexo" htmlFor="sex" required>
                    <Select
                      id="sex"
                      value={sex}
                      onChange={(event) =>
                        setSex(event.target.value as AnimalSex)
                      }
                    >
                      <option value="female">Fêmea</option>
                      <option value="male">Macho</option>
                    </Select>
                  </Field>

                  <Field label="Categoria" htmlFor="category" required>
                    <Select
                      id="category"
                      value={category}
                      onChange={(event) =>
                        setCategory(event.target.value as AnimalCategory)
                      }
                    >
                      {CATEGORY_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {CATEGORY_LABELS[option]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                <Field
                  label="Nascimento"
                  htmlFor="birthDate"
                  hint="Opcional. Usado para calcular idade."
                >
                  <Input
                    id="birthDate"
                    type="date"
                    value={birthDate}
                    onChange={(event) => setBirthDate(event.target.value)}
                  />
                </Field>

                {error ? <Alert tone="error">{error}</Alert> : null}
                {message ? <Alert tone="success">{message}</Alert> : null}

                <Button type="submit" disabled={busy} className="w-full">
                  <Plus className="size-4" aria-hidden />
                  {busy ? "Salvando…" : "Cadastrar animal"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Novo lote</CardTitle>
            <CardDescription>
              Agrupe animais por pasto ou categoria. Funciona offline.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.farms.length === 0 ? (
              <Alert tone="info">
                Conecte-se e sincronize para carregar as fazendas antes de criar
                lotes.
              </Alert>
            ) : (
              <form onSubmit={handleCreateLot} className="space-y-3">
                <Field label="Fazenda" htmlFor="lotFarm" required>
                  <Select
                    id="lotFarm"
                    value={lotFarmId}
                    onChange={(event) => setLotFarmId(event.target.value)}
                  >
                    {data.farms.map((farm) => (
                      <option key={farm.id} value={farm.id}>
                        {farm.name}
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field label="Nome do lote" htmlFor="lotName" required>
                  <Input
                    id="lotName"
                    value={lotName}
                    onChange={(event) => setLotName(event.target.value)}
                    placeholder="Ex.: Lote 4 · Recria"
                    maxLength={120}
                  />
                </Field>

                {lotError ? <Alert tone="error">{lotError}</Alert> : null}
                {lotMessage ? (
                  <Alert tone="success">{lotMessage}</Alert>
                ) : null}

                <Button type="submit" variant="secondary" disabled={lotBusy}>
                  {lotBusy ? "Salvando…" : "Criar lote"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-2 pt-5">
            <div className="text-xs text-muted">
              {data.animals.length} animal(is) · {data.snapshot.pending}{" "}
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

        {data.conflicts.length > 0 ? (
          <Card className="border-amber-300">
            <CardHeader>
              <CardTitle>Edições em conflito</CardTitle>
              <CardDescription>
                Outra pessoa alterou o mesmo animal antes de você. Reaplique com
                a versão atual ou descarte.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3">
                {data.conflicts.map((item) => {
                  const animalId = String(item.payload.id ?? "");
                  const animal = data.animals.find(
                    (candidate) => candidate.id === animalId,
                  );

                  return (
                    <li
                      key={item.seq ?? item.id}
                      className="rounded-lg border border-line px-3 py-2"
                    >
                      <p className="text-sm font-medium">
                        Brinco {animal?.tag ?? "—"}
                      </p>
                      <p className="text-xs text-muted">
                        {item.status === "conflict"
                          ? "Sua alteração não foi aplicada porque o cadastro mudou em outro aparelho."
                          : `Sua alteração não foi aplicada (${item.last_error ?? "erro"}).`}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {item.status === "conflict" ? (
                          <Button
                            type="button"
                            size="sm"
                            disabled={conflictBusy || item.seq === undefined}
                            onClick={() =>
                              item.seq !== undefined &&
                              void handleRetryConflict(item.seq)
                            }
                          >
                            Tentar novamente
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={conflictBusy || item.seq === undefined}
                          onClick={() =>
                            item.seq !== undefined &&
                            void handleDiscardConflict(item.seq)
                          }
                        >
                          Descartar
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        ) : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Rebanho</CardTitle>
          <CardDescription>
            Pesagens registradas neste aparelho, com GMD calculado localmente.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.animals.length === 0 ? (
            <EmptyState
              title="Nenhum animal cadastrado"
              description="Cadastre o primeiro brinco para começar as pesagens."
              className="px-3 py-8"
            />
          ) : (
            <ul className="divide-y divide-line">
              {data.animals.map((animal) => {
                const history = weighings.get(animal.id) ?? [];
                const latest = history[0];
                const previous = history[1];
                const gmd = gmdBetween(
                  latest?.weight_kg,
                  latest?.measured_at,
                  previous?.weight_kg,
                  previous?.measured_at,
                );

                return (
                  <AnimalRow
                    key={animal.id}
                    animal={animal}
                    farmName={farmNames.get(animal.farm_id) ?? "Fazenda"}
                    lotName={
                      animal.lot_id ? lotNames.get(animal.lot_id) ?? null : null
                    }
                    latest={latest}
                    gmd={gmd}
                    pending={data.pendingAnimalIds.has(animal.id)}
                    failed={data.failedAnimalIds.has(animal.id)}
                    lots={data.lots.filter(
                      (lot) => lot.farm_id === animal.farm_id,
                    )}
                    onWeighed={load}
                    onMoved={load}
                    onEdited={load}
                  />
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function AnimalRow({
  animal,
  farmName,
  lotName,
  latest,
  gmd,
  pending,
  failed,
  lots,
  onWeighed,
  onMoved,
  onEdited,
}: {
  animal: LocalAnimal;
  farmName: string;
  lotName: string | null;
  latest?: LocalWeighing;
  gmd: number | null;
  pending: boolean;
  failed: boolean;
  lots: LocalLot[];
  onWeighed: () => Promise<void>;
  onMoved: () => Promise<void>;
  onEdited: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [weight, setWeight] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [selectedLot, setSelectedLot] = useState("");
  const [moveBusy, setMoveBusy] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editTag, setEditTag] = useState(animal.tag);
  const [editCategory, setEditCategory] = useState<AnimalCategory>(
    animal.category,
  );
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  async function handleWeigh(event: FormEvent<HTMLFormElement>) {    event.preventDefault();
    setError(null);

    const value = Number(weight.replace(",", "."));
    if (!Number.isFinite(value) || value <= 0 || value >= 3000) {
      setError("Informe um peso válido em kg.");
      return;
    }

    setBusy(true);
    try {
      await recordWeighing({
        farmId: animal.farm_id,
        animalId: animal.id,
        weightKg: value,
      });
      setWeight("");
      setOpen(false);
      await onWeighed();
    } catch {
      setError("Não foi possível salvar a pesagem.");
    } finally {
      setBusy(false);
    }
  }

  async function handleMove(event: FormEvent<HTMLFormElement>) {    event.preventDefault();
    setMoveError(null);

    const targetLot = selectedLot || animal.lot_id || lots[0]?.id || "";
    if (!targetLot) {
      setMoveError("Cadastre um lote antes de mover o animal.");
      return;
    }
    if (targetLot === animal.lot_id) {
      setMoveError("O animal já está neste lote.");
      return;
    }

    setMoveBusy(true);
    try {
      await moveAnimal({
        farmId: animal.farm_id,
        animalId: animal.id,
        lotId: targetLot,
      });
      setMoveOpen(false);
      setSelectedLot("");
      await onMoved();
    } catch {
      setMoveError("Não foi possível mover o animal.");
    } finally {
      setMoveBusy(false);
    }
  }

  async function handleEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEditError(null);

    if (editTag.trim().length === 0) {
      setEditError("Informe o brinco.");
      return;
    }

    setEditBusy(true);
    try {
      await updateAnimal({
        animalId: animal.id,
        tag: editTag.trim(),
        category: editCategory,
      });
      setEditOpen(false);
      await onEdited();
    } catch {
      setEditError("Não foi possível salvar a edição.");
    } finally {
      setEditBusy(false);
    }
  }

  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium">Brinco {animal.tag || "—"}</p>
          <p className="mt-0.5 text-xs text-muted">
            {CATEGORY_LABELS[animal.category]} · {SEX_LABELS[animal.sex]} ·{" "}
            {farmName}
            {lotName ? ` · ${lotName}` : ""}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Badge tone="neutral">
              {latest
                ? `${Number(latest.weight_kg).toLocaleString("pt-BR", {
                    maximumFractionDigits: 1,
                  })} kg`
                : "sem pesagem"}
            </Badge>
            {gmd !== null ? (
              <Badge tone={gmd >= 0 ? "success" : "accent"}>
                {gmd.toFixed(3)} kg/dia
              </Badge>
            ) : null}
            {pending ? <Badge tone="accent">Pendente</Badge> : null}
            {failed ? <Badge tone="danger">Falha</Badge> : null}
          </div>
          {latest ? (
            <p className="mt-1 text-[11px] text-muted">
              última pesagem em {formatDateTime(latest.measured_at)}
            </p>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setMoveOpen(false);
              setEditOpen(false);
              setOpen((current) => !current);
            }}
            aria-expanded={open}
          >
            {open ? "Fechar" : "Pesar"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setOpen(false);
              setEditOpen(false);
              setMoveOpen((current) => !current);
            }}
            aria-expanded={moveOpen}
          >
            {moveOpen ? "Fechar" : "Mover"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setOpen(false);
              setMoveOpen(false);
              setEditOpen((current) => !current);
            }}
            aria-expanded={editOpen}
          >
            {editOpen ? "Fechar" : "Editar"}
          </Button>
        </div>
      </div>

      {open ? (
        <form onSubmit={handleWeigh} className="mt-3 space-y-2">
          <label htmlFor={`weight-${animal.id}`} className="sr-only">
            Peso em kg do brinco {animal.tag}
          </label>
          <div className="flex items-end gap-2">
            <Input
              id={`weight-${animal.id}`}
              type="number"
              inputMode="decimal"
              step="0.1"
              min="1"
              max="3000"
              placeholder="Peso em kg"
              value={weight}
              onChange={(event) => setWeight(event.target.value)}
              className="flex-1"
            />
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? "Salvando…" : "Registrar"}
            </Button>
          </div>
          {error ? <p className="text-xs text-red-700">{error}</p> : null}
        </form>
      ) : null}

      {moveOpen ? (
        <form onSubmit={handleMove} className="mt-3 space-y-2">
          {lots.length === 0 ? (
            <p className="text-xs text-muted">
              Nenhum lote nesta fazenda. Crie um lote ao lado.
            </p>
          ) : (
            <>
              <label htmlFor={`lot-${animal.id}`} className="sr-only">
                Lote de destino do brinco {animal.tag}
              </label>
              <div className="flex items-end gap-2">
                <Select
                  id={`lot-${animal.id}`}
                  value={selectedLot || animal.lot_id || lots[0]?.id || ""}
                  onChange={(event) => setSelectedLot(event.target.value)}
                  className="flex-1"
                >
                  {lots.map((lot) => (
                    <option key={lot.id} value={lot.id}>
                      {lot.name}
                    </option>
                  ))}
                </Select>
                <Button type="submit" size="sm" disabled={moveBusy}>
                  {moveBusy ? "Movendo…" : "Mover"}
                </Button>
              </div>
            </>
          )}
          {moveError ? (
            <p className="text-xs text-red-700">{moveError}</p>
          ) : null}
        </form>
      ) : null}

      {editOpen ? (
        <form onSubmit={handleEdit} className="mt-3 space-y-2">
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-32 flex-1">
              <label
                htmlFor={`edit-tag-${animal.id}`}
                className="sr-only"
              >
                Brinco do animal
              </label>
              <Input
                id={`edit-tag-${animal.id}`}
                value={editTag}
                onChange={(event) => setEditTag(event.target.value)}
                maxLength={40}
                placeholder="Brinco"
              />
            </div>
            <div className="w-40">
              <label
                htmlFor={`edit-cat-${animal.id}`}
                className="sr-only"
              >
                Categoria do animal
              </label>
              <Select
                id={`edit-cat-${animal.id}`}
                value={editCategory}
                onChange={(event) =>
                  setEditCategory(event.target.value as AnimalCategory)
                }
              >
                {CATEGORY_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {CATEGORY_LABELS[option]}
                  </option>
                ))}
              </Select>
            </div>
            <Button type="submit" size="sm" disabled={editBusy}>
              {editBusy ? "Salvando…" : "Salvar"}
            </Button>
          </div>
          <p className="text-[11px] text-muted">
            Edição offline. Se outra pessoa alterar antes, você decide o que
            manter.
          </p>
          {editError ? (
            <p className="text-xs text-red-700">{editError}</p>
          ) : null}
        </form>
      ) : null}
    </li>
  );
}
