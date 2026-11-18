"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { RefreshCw, Sprout, Tractor } from "lucide-react";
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
import {
  OPERATION_LABELS,
  OPERATION_OPTIONS,
  type OperationKind,
} from "@/lib/agri";
import { formatDate } from "@/lib/format";
import {
  getOfflineDb,
  type LocalFarm,
  type LocalField,
  type LocalOperation,
} from "@/lib/offline/db";
import {
  getSyncSnapshot,
  recordField,
  recordFieldOperation,
  syncNow,
  type SyncSnapshot,
} from "@/lib/offline/sync";

type AgricultureData = {
  farms: LocalFarm[];
  fields: LocalField[];
  operations: LocalOperation[];
  snapshot: SyncSnapshot;
};

export function AgricultureClient({ canManage }: { canManage: boolean }) {
  const [data, setData] = useState<AgricultureData | null>(null);

  const [fieldFarmId, setFieldFarmId] = useState("");
  const [fieldName, setFieldName] = useState("");
  const [fieldArea, setFieldArea] = useState("");
  const [fieldMessage, setFieldMessage] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const [opFarmId, setOpFarmId] = useState("");
  const [opFieldId, setOpFieldId] = useState("");
  const [opKind, setOpKind] = useState<OperationKind>("planting");
  const [opArea, setOpArea] = useState("");
  const [opNotes, setOpNotes] = useState("");
  const [opMessage, setOpMessage] = useState<string | null>(null);
  const [opError, setOpError] = useState<string | null>(null);
  const [opBusy, setOpBusy] = useState(false);

  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const db = getOfflineDb();
      const [farms, fields, operations, snapshot] = await Promise.all([
        db.farms.orderBy("name").toArray(),
        db.fields.toArray(),
        db.operations.orderBy("started_at").reverse().limit(30).toArray(),
        getSyncSnapshot(),
      ]);

      fields.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

      setData({ farms, fields, operations, snapshot });
      setFieldFarmId((current) => current || farms[0]?.id || "");
      setOpFarmId((current) => current || farms[0]?.id || "");
    } catch (error) {
      if (process.env.NODE_ENV !== "production") {
        console.error("lavoura-load", error);
      }
    }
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

  async function handleCreateField(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldMessage(null);
    setFieldError(null);

    const area = Number(fieldArea.replace(",", "."));
    if (!fieldFarmId) {
      setFieldError("Escolha a fazenda.");
      return;
    }
    if (fieldName.trim().length === 0) {
      setFieldError("Informe o nome do talhão.");
      return;
    }
    if (!Number.isFinite(area) || area <= 0) {
      setFieldError("Informe a área em hectares.");
      return;
    }

    try {
      await recordField({
        farmId: fieldFarmId,
        name: fieldName,
        areaHa: area,
      });
      setFieldName("");
      setFieldArea("");
      setFieldMessage("Talhão salvo neste aparelho.");
      await load();
    } catch {
      setFieldError("Não foi possível salvar o talhão.");
    }
  }

  async function handleCreateOperation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOpMessage(null);
    setOpError(null);

    const fieldsForFarm = data?.fields.filter(
      (item) => item.farm_id === opFarmId,
    ) ?? [];
    const selected =
      fieldsForFarm.find((item) => item.id === opFieldId) ?? fieldsForFarm[0];

    if (!selected) {
      setOpError("Cadastre um talhão antes de apontar a operação.");
      return;
    }

    const area = opArea.trim()
      ? Number(opArea.replace(",", "."))
      : selected.area_ha
        ? Number(selected.area_ha)
        : null;

    if (area !== null && (!Number.isFinite(area) || area <= 0)) {
      setOpError("Informe uma área válida.");
      return;
    }

    setOpBusy(true);
    try {
      await recordFieldOperation({
        farmId: selected.farm_id,
        fieldId: selected.id,
        kind: opKind,
        areaHa: area,
        notes: opNotes || null,
      });
      setOpNotes("");
      setOpArea("");
      setOpMessage("Operação registrada neste aparelho.");
      await load();
    } catch {
      setOpError("Não foi possível registrar a operação.");
    } finally {
      setOpBusy(false);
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
          Carregando a lavoura deste aparelho…
        </CardContent>
      </Card>
    );
  }

  const farmNames = new Map(data.farms.map((farm) => [farm.id, farm.name]));
  const fieldNames = new Map(
    data.fields.map((field) => [field.id, field.name]),
  );
  const fieldsForFarm = data.fields.filter((item) => item.farm_id === opFarmId);
  const selectedField =
    fieldsForFarm.find((item) => item.id === opFieldId) ?? fieldsForFarm[0];

  return (
    <div className="grid gap-5 lg:grid-cols-[0.95fr_1.05fr]">
      <div className="space-y-4">
        {canManage ? (
          <Card>
            <CardHeader>
              <CardTitle>Novo talhão</CardTitle>
              <CardDescription>
                Área de lavoura com manejo próprio. Funciona offline.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data.farms.length === 0 ? (
                <Alert tone="info">
                  Conecte-se e sincronize para carregar as fazendas antes de
                  criar talhões.
                </Alert>
              ) : (
                <form onSubmit={handleCreateField} className="space-y-3">
                  <Field label="Fazenda" htmlFor="fieldFarm" required>
                    <Select
                      id="fieldFarm"
                      value={fieldFarmId}
                      onChange={(event) => setFieldFarmId(event.target.value)}
                    >
                      {data.farms.map((farm) => (
                        <option key={farm.id} value={farm.id}>
                          {farm.name}
                        </option>
                      ))}
                    </Select>
                  </Field>

                  <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
                    <Field label="Nome do talhão" htmlFor="fieldName" required>
                      <Input
                        id="fieldName"
                        value={fieldName}
                        onChange={(event) => setFieldName(event.target.value)}
                        placeholder="Ex.: Talhão 7"
                        maxLength={120}
                      />
                    </Field>
                    <Field label="Área (ha)" htmlFor="fieldArea" required>
                      <Input
                        id="fieldArea"
                        inputMode="decimal"
                        value={fieldArea}
                        onChange={(event) => setFieldArea(event.target.value)}
                        placeholder="42,5"
                      />
                    </Field>
                  </div>

                  {fieldError ? <Alert tone="error">{fieldError}</Alert> : null}
                  {fieldMessage ? (
                    <Alert tone="success">{fieldMessage}</Alert>
                  ) : null}

                  <Button type="submit" variant="secondary">
                    <Sprout className="size-4" aria-hidden />
                    Criar talhão
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>Apontar operação</CardTitle>
            <CardDescription>
              Plantio, pulverização, adubação ou colheita por talhão.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {data.fields.length === 0 ? (
              <Alert tone="info">
                Nenhum talhão disponível. {canManage
                  ? "Cadastre o primeiro acima."
                  : "Peça ao agrônomo ou gerente para cadastrar e sincronize."}
              </Alert>
            ) : (
              <form onSubmit={handleCreateOperation} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Fazenda" htmlFor="opFarm" required>
                    <Select
                      id="opFarm"
                      value={opFarmId}
                      onChange={(event) => {
                        setOpFarmId(event.target.value);
                        setOpFieldId("");
                        setOpArea("");
                      }}
                    >
                      {data.farms.map((farm) => (
                        <option key={farm.id} value={farm.id}>
                          {farm.name}
                        </option>
                      ))}
                    </Select>
                  </Field>

                  <Field label="Talhão" htmlFor="opField" required>
                    <Select
                      id="opField"
                      value={selectedField?.id ?? ""}
                      onChange={(event) => {
                        setOpFieldId(event.target.value);
                        setOpArea("");
                      }}
                    >
                      {fieldsForFarm.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Operação" htmlFor="opKind" required>
                    <Select
                      id="opKind"
                      value={opKind}
                      onChange={(event) =>
                        setOpKind(event.target.value as OperationKind)
                      }
                    >
                      {OPERATION_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {OPERATION_LABELS[option]}
                        </option>
                      ))}
                    </Select>
                  </Field>

                  <Field
                    label="Área (ha)"
                    htmlFor="opArea"
                    hint="Em branco usa a área do talhão."
                  >
                    <Input
                      id="opArea"
                      inputMode="decimal"
                      value={opArea}
                      onChange={(event) => setOpArea(event.target.value)}
                      placeholder={selectedField?.area_ha ?? "42,5"}
                    />
                  </Field>
                </div>

                <Field label="Observações" htmlFor="opNotes">
                  <Textarea
                    id="opNotes"
                    value={opNotes}
                    onChange={(event) => setOpNotes(event.target.value)}
                    placeholder="Produto, dose, implemento…"
                    maxLength={2000}
                  />
                </Field>

                {opError ? <Alert tone="error">{opError}</Alert> : null}
                {opMessage ? <Alert tone="success">{opMessage}</Alert> : null}

                <Button type="submit" disabled={opBusy} className="w-full">
                  <Tractor className="size-4" aria-hidden />
                  {opBusy ? "Registrando…" : "Registrar operação"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-2 pt-5">
            <div className="text-xs text-muted">
              {data.fields.length} talhão(ões) · {data.snapshot.pending}{" "}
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
          <CardTitle>Operações recentes</CardTitle>
          <CardDescription>
            Registradas neste aparelho, mesmo antes de sincronizar.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.operations.length === 0 ? (
            <EmptyState
              title="Nenhuma operação ainda"
              description="Aponte o primeiro plantio, pulverização ou colheita."
              className="px-3 py-8"
            />
          ) : (
            <ul className="divide-y divide-line">
              {data.operations.map((operation) => (
                <li
                  key={operation.id}
                  className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      {OPERATION_LABELS[operation.kind as OperationKind] ??
                        operation.kind}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {fieldNames.get(operation.field_id) ?? "Talhão"} ·{" "}
                      {farmNames.get(operation.farm_id) ?? "Fazenda"}
                      {operation.area_ha
                        ? ` · ${Number(operation.area_ha).toLocaleString("pt-BR", {
                            maximumFractionDigits: 2,
                          })} ha`
                        : ""}
                    </p>
                    {operation.notes ? (
                      <p className="mt-1 text-xs text-muted">
                        {operation.notes}
                      </p>
                    ) : null}
                  </div>
                  <Badge tone="neutral">
                    {formatDate(operation.started_at)}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
