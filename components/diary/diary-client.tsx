"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { BookOpen, RefreshCw, WifiOff } from "lucide-react";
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
import { Field, Select, Textarea } from "@/components/ui/field";
import { formatDateTime, relativeTime } from "@/lib/format";
import {
  getOfflineDb,
  type LocalFarm,
  type LocalNote,
} from "@/lib/offline/db";
import {
  getSyncSnapshot,
  recordFieldNote,
  resetLocalData,
  syncNow,
  type SyncSnapshot,
} from "@/lib/offline/sync";

const STATE_LABEL: Record<LocalNote["sync_state"], string> = {
  pending: "Pendente",
  synced: "Sincronizado",
  error: "Falha",
};

const STATE_TONE: Record<
  LocalNote["sync_state"],
  "accent" | "success" | "danger"
> = {
  pending: "accent",
  synced: "success",
  error: "danger",
};

export function DiaryClient() {
  const [farms, setFarms] = useState<LocalFarm[]>([]);
  const [notes, setNotes] = useState<LocalNote[]>([]);
  const [farmId, setFarmId] = useState("");
  const [body, setBody] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [snapshot, setSnapshot] = useState<SyncSnapshot | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;

    const load = async () => {
      const db = getOfflineDb();
      const [farmRows, noteRows, sync] = await Promise.all([
        db.farms.orderBy("name").toArray(),
        db.notes.orderBy("observed_at").reverse().limit(20).toArray(),
        getSyncSnapshot(),
      ]);

      if (!active) return;
      setFarms(farmRows);
      setNotes(noteRows);
      setSnapshot(sync);
      setFarmId((current) => current || farmRows[0]?.id || "");
      setReady(true);
    };

    void load();

    const onSync = () => {
      void load();
    };

    window.addEventListener("agro:sync", onSync);
    return () => {
      active = false;
      window.removeEventListener("agro:sync", onSync);
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setError(null);

    if (!farmId) {
      setError("Escolha a fazenda antes de salvar.");
      return;
    }
    if (body.trim().length === 0) {
      setError("Escreva o que aconteceu no campo.");
      return;
    }

    setBusy(true);
    try {
      await recordFieldNote({ farmId, body: body.trim() });
      setBody("");
      setMessage(
        "Registro salvo neste aparelho. Vai sincronizar assim que houver sinal.",
      );

      const db = getOfflineDb();
      const [noteRows, sync] = await Promise.all([
        db.notes.orderBy("observed_at").reverse().limit(20).toArray(),
        getSyncSnapshot(),
      ]);
      setNotes(noteRows);
      setSnapshot(sync);
    } catch {
      setError("Não foi possível salvar o registro neste aparelho.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSync() {
    setBusy(true);
    setError(null);
    try {
      setSnapshot(await syncNow());
      const db = getOfflineDb();
      setNotes(
        await db.notes.orderBy("observed_at").reverse().limit(20).toArray(),
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDownload() {
    setBusy(true);
    setError(null);
    try {
      setSnapshot(await resetLocalData());
      const db = getOfflineDb();
      setFarms(await db.farms.orderBy("name").toArray());
      setNotes(
        await db.notes.orderBy("observed_at").reverse().limit(20).toArray(),
      );
    } catch {
      setError("Não foi possível baixar os dados agora.");
    } finally {
      setBusy(false);
    }
  }

  const farmNames = new Map(farms.map((farm) => [farm.id, farm.name]));

  if (!ready) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted">
          Preparando o diário neste aparelho…
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Novo registro</CardTitle>
            <CardDescription>
              Funciona sem sinal. O registro fica neste aparelho até
              sincronizar.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {farms.length === 0 ? (
              <div className="space-y-3">
                <Alert tone="info">
                  Nenhuma fazenda disponível offline. Conecte-se à internet uma
                  vez e baixe os dados.
                </Alert>
                <Button
                  type="button"
                  onClick={handleDownload}
                  disabled={busy}
                  className="w-full"
                >
                  {busy ? "Baixando…" : "Baixar dados da fazenda"}
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <Field label="Fazenda" htmlFor="farmId" required>
                  <Select
                    id="farmId"
                    value={farmId}
                    onChange={(event) => setFarmId(event.target.value)}
                  >
                    {farms.map((farm) => (
                      <option key={farm.id} value={farm.id}>
                        {farm.name}
                      </option>
                    ))}
                  </Select>
                </Field>

                <Field
                  label="O que aconteceu no campo"
                  htmlFor="body"
                  hint="Ex.: pasto 2 com boa disponibilidade, cerca do lote 4 arrombada."
                  required
                >
                  <Textarea
                    id="body"
                    value={body}
                    onChange={(event) => setBody(event.target.value)}
                    placeholder="Escreva com suas palavras…"
                    maxLength={4000}
                    className="min-h-32"
                  />
                </Field>

                {error ? <Alert tone="error">{error}</Alert> : null}
                {message ? <Alert tone="success">{message}</Alert> : null}
                {snapshot?.error ? (
                  <Alert tone="error">{snapshot.error}</Alert>
                ) : null}

                <Button type="submit" disabled={busy} className="w-full">
                  {busy ? "Salvando…" : "Registrar"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-2 pt-5">
            <div className="text-xs text-muted">
              {snapshot?.lastSyncAt
                ? `Última sincronização: ${formatDateTime(snapshot.lastSyncAt)}`
                : "Ainda não sincronizou neste aparelho."}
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
            {notes.length === 0
              ? "Os registros aparecem aqui, mesmo antes de sincronizar."
              : `${notes.length} registro(s) neste aparelho.`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {notes.length === 0 ? (
            <EmptyState
              title="Nenhum registro ainda"
              description="Use o diário para anotar pasto, cerca, água, praga ou qualquer ocorrência."
              className="px-3 py-8"
            />
          ) : (
            <ul className="divide-y divide-line">
              {notes.map((note) => (
                <li key={note.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm leading-relaxed">{note.body}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                        <span className="inline-flex items-center gap-1">
                          <BookOpen className="size-3.5" aria-hidden />
                          {farmNames.get(note.farm_id) ?? "Fazenda"}
                        </span>
                        <span>·</span>
                        <span title={formatDateTime(note.observed_at)}>
                          {relativeTime(note.observed_at)}
                        </span>
                      </p>
                    </div>
                    <Badge tone={STATE_TONE[note.sync_state]}>
                      {STATE_LABEL[note.sync_state]}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {snapshot && !snapshot.online ? (
            <p className="mt-4 flex items-center gap-1.5 text-xs text-muted">
              <WifiOff className="size-3.5" aria-hidden />
              Sem conexão. Os registros ficam na fila deste aparelho.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
