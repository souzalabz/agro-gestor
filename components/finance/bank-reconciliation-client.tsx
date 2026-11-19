"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ChangeEvent } from "react";
import { RefreshCw, Upload } from "lucide-react";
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
import { formatCents, formatDueDate } from "@/lib/finance";
import { parseOfx } from "@/lib/ofx";
import {
  getOfflineDb,
  type LocalBankTransaction,
  type LocalFinanceAccount,
  type LocalFinanceEntry,
} from "@/lib/offline/db";
import {
  getSyncSnapshot,
  ignoreBankTransaction,
  matchBankTransaction,
  recordBankTransactions,
  syncNow,
  type SyncSnapshot,
} from "@/lib/offline/sync";

type ReconciliationData = {
  accounts: LocalFinanceAccount[];
  transactions: LocalBankTransaction[];
  entries: LocalFinanceEntry[];
  snapshot: SyncSnapshot;
};

type StatusFilter = "pending" | "matched" | "ignored" | "all";

const FILTER_LABELS: Record<StatusFilter, string> = {
  pending: "Pendentes",
  matched: "Conciliados",
  ignored: "Ignorados",
  all: "Todos",
};

function expectedKind(amountCents: number): "receivable" | "payable" {
  return amountCents > 0 ? "receivable" : "payable";
}

export function BankReconciliationClient() {
  const [data, setData] = useState<ReconciliationData | null>(null);
  const [accountId, setAccountId] = useState("");
  const [content, setContent] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [filter, setFilter] = useState<StatusFilter>("pending");
  const [matchingId, setMatchingId] = useState<string | null>(null);
  const [candidateId, setCandidateId] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const load = useCallback(async () => {
    const db = getOfflineDb();
    const [accounts, transactions, entries, snapshot] = await Promise.all([
      db.financeAccounts.orderBy("name").toArray(),
      db.bankTransactions.toArray(),
      db.financeEntries.toArray(),
      getSyncSnapshot(),
    ]);

    setData({ accounts, transactions, entries, snapshot });
    setAccountId((current) => current || accounts[0]?.id || "");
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

  const parsed = useMemo(
    () =>
      content.trim().length > 0
        ? parseOfx(content)
        : { transactions: [], skipped: 0 },
    [content],
  );

  const previewTotals = useMemo(() => {
    let inflow = 0;
    let outflow = 0;
    for (const transaction of parsed.transactions) {
      if (transaction.amountCents > 0) inflow += transaction.amountCents;
      else outflow += Math.abs(transaction.amountCents);
    }
    return { inflow, outflow };
  }, [parsed]);

  const entryById = useMemo(
    () => new Map((data?.entries ?? []).map((entry) => [entry.id, entry])),
    [data],
  );

  const accountTransactions = useMemo(
    () =>
      (data?.transactions ?? [])
        .filter((transaction) => transaction.account_id === accountId)
        .sort((a, b) => b.posted_at.localeCompare(a.posted_at)),
    [data, accountId],
  );

  const visibleTransactions = useMemo(
    () =>
      accountTransactions.filter(
        (transaction) =>
          filter === "all" || transaction.status === filter,
      ),
    [accountTransactions, filter],
  );

  const counts = useMemo(() => {
    const result = { pending: 0, matched: 0, ignored: 0 };
    let inflow = 0;
    let outflow = 0;
    for (const transaction of accountTransactions) {
      result[transaction.status] += 1;
      if (transaction.status === "pending") {
        if (transaction.amount_cents > 0) inflow += transaction.amount_cents;
        else outflow += Math.abs(transaction.amount_cents);
      }
    }
    return { ...result, inflow, outflow };
  }, [accountTransactions]);

  function candidatesFor(transaction: LocalBankTransaction): LocalFinanceEntry[] {
    const kind = expectedKind(transaction.amount_cents);
    const amount = Math.abs(transaction.amount_cents);
    return (data?.entries ?? [])
      .filter(
        (entry) =>
          entry.status === "open" &&
          entry.kind === kind &&
          entry.amount_cents === amount,
      )
      .sort((a, b) => a.due_date.localeCompare(b.due_date));
  }

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setFileName(file.name);
    setContent(text);
    setMessage(null);
    setError(null);
  }

  async function handleImport() {
    setMessage(null);
    setError(null);

    const account = data?.accounts.find(
      (candidate) => candidate.id === accountId,
    );
    if (!account) {
      setError("Escolha a conta do extrato.");
      return;
    }
    if (parsed.transactions.length === 0) {
      setError("Nenhum lançamento válido encontrado no OFX.");
      return;
    }
    if (parsed.transactions.length > 500) {
      setError("Importe no máximo 500 lançamentos por arquivo.");
      return;
    }

    setBusy(true);
    try {
      const result = await recordBankTransactions({
        accountId: account.id,
        transactions: parsed.transactions.map((transaction) => ({
          fitid: transaction.fitid,
          postedAt: transaction.postedAt,
          amountCents: transaction.amountCents,
          memo: transaction.memo,
        })),
      });

      setMessage(
        `Importados ${result.imported} lançamento(s)` +
          (result.skipped > 0
            ? `, ${result.skipped} já existia(m)`
            : "") +
          (parsed.skipped > 0
            ? `, ${parsed.skipped} linha(s) sem data/valor ignorada(s)`
            : "") +
          ".",
      );
      setContent("");
      setFileName(null);
      await load();
    } catch {
      setError("Não foi possível importar o extrato.");
    } finally {
      setBusy(false);
    }
  }

  async function handleMatch(
    transaction: LocalBankTransaction,
    entryId: string,
  ) {
    setActionError(null);
    setActionBusy(true);
    try {
      await matchBankTransaction({
        transactionId: transaction.id,
        entryId,
      });
      setMatchingId(null);
      setMessage("Lançamento conciliado neste aparelho.");
      await load();
    } catch {
      setActionError("Não foi possível conciliar o lançamento.");
    } finally {
      setActionBusy(false);
    }
  }

  async function handleIgnore(transaction: LocalBankTransaction) {
    setActionError(null);
    setActionBusy(true);
    try {
      await ignoreBankTransaction(transaction.id);
      setMatchingId(null);
      setMessage("Lançamento ignorado neste aparelho.");
      await load();
    } catch {
      setActionError("Não foi possível ignorar o lançamento.");
    } finally {
      setActionBusy(false);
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
          Carregando a conciliação deste aparelho…
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      {message ? <Alert tone="success">{message}</Alert> : null}
      {error ? <Alert tone="error">{error}</Alert> : null}
      {actionError ? <Alert tone="error">{actionError}</Alert> : null}

      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Importar extrato OFX</CardTitle>
              <CardDescription>
                Arquivo do banco ou conteúdo colado. Lançamentos repetidos pelo
                FITID são ignorados.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Field label="Conta" htmlFor="ofxAccount" required>
                <Select
                  id="ofxAccount"
                  value={accountId}
                  onChange={(event) => {
                    setAccountId(event.target.value);
                    setMatchingId(null);
                    setMessage(null);
                    setError(null);
                  }}
                >
                  {data.accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name} · {account.kind === "cash" ? "Caixa" : "Banco"}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="Arquivo OFX" htmlFor="ofxFile">
                <input
                  id="ofxFile"
                  type="file"
                  accept=".ofx,.qfx,text/plain"
                  onChange={handleFile}
                  className="block w-full text-sm text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-brand-700 file:px-3 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-brand-800"
                />
              </Field>

              <Field
                label="Ou cole o conteúdo"
                htmlFor="ofxText"
                hint={fileName ? `Arquivo: ${fileName}` : undefined}
              >
                <Textarea
                  id="ofxText"
                  value={content}
                  onChange={(event) => {
                    setContent(event.target.value);
                    setMessage(null);
                    setError(null);
                  }}
                  placeholder="<OFX>…"
                  className="min-h-32 font-mono text-xs"
                />
              </Field>

              {parsed.transactions.length > 0 ? (
                <div className="rounded-lg border border-line bg-surface p-3 text-xs">
                  <p className="font-medium">
                    {parsed.transactions.length} lançamento(s) válido(s)
                    {parsed.skipped > 0
                      ? ` · ${parsed.skipped} ignorado(s)`
                      : ""}
                  </p>
                  <p className="mt-1 text-muted">
                    Entradas {formatCents(previewTotals.inflow)} · Saídas{" "}
                    {formatCents(previewTotals.outflow)}
                  </p>
                  <ul className="mt-2 space-y-1">
                    {parsed.transactions.slice(0, 4).map((transaction) => (
                      <li
                        key={`${transaction.fitid}-${transaction.postedAt}`}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="truncate text-muted">
                          {formatDueDate(transaction.postedAt)} ·{" "}
                          {transaction.memo ?? "Sem descrição"}
                        </span>
                        <span className="shrink-0 tabular-nums">
                          {formatCents(transaction.amountCents)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <Button
                type="button"
                onClick={handleImport}
                disabled={busy || parsed.transactions.length === 0}
                className="w-full"
              >
                <Upload className="size-4" aria-hidden />
                {busy
                  ? "Importando…"
                  : `Importar ${parsed.transactions.length || ""} lançamento(s)`}
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="space-y-2 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <span>
                  {data.snapshot.pending} pendente(s) de sincronização
                </span>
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
              <p className="text-xs text-muted">
                Conciliar o lançamento também baixa o título e atualiza o fluxo
                de caixa.
              </p>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Extrato</CardTitle>
                <CardDescription>
                  {counts.pending} pendente(s) · entradas{" "}
                  {formatCents(counts.inflow)} · saídas{" "}
                  {formatCents(counts.outflow)}
                </CardDescription>
              </div>
              <Select
                aria-label="Filtrar lançamentos"
                className="h-9 w-auto"
                value={filter}
                onChange={(event) =>
                  setFilter(event.target.value as StatusFilter)
                }
              >
                {(Object.keys(FILTER_LABELS) as StatusFilter[]).map((option) => (
                  <option key={option} value={option}>
                    {FILTER_LABELS[option]}
                  </option>
                ))}
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {visibleTransactions.length === 0 ? (
              <EmptyState
                title="Nenhum lançamento nesse filtro"
                description="Importe um OFX ou troque o filtro para ver o extrato."
                className="px-3 py-8"
              />
            ) : (
              <ul className="divide-y divide-line">
                {visibleTransactions.map((transaction) => {
                  const candidates = candidatesFor(transaction);
                  const matchedEntry = transaction.finance_entry_id
                    ? entryById.get(transaction.finance_entry_id)
                    : undefined;
                  const matching = matchingId === transaction.id;

                  return (
                    <li key={transaction.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {transaction.memo ?? "Lançamento bancário"}
                          </p>
                          <p className="mt-0.5 text-xs text-muted">
                            {formatDueDate(transaction.posted_at)} ·{" "}
                            {transaction.amount_cents > 0 ? "Entrada" : "Saída"}
                            {matchedEntry
                              ? ` · conciliado com ${matchedEntry.description}`
                              : ""}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p
                            className={`text-sm font-medium tabular-nums ${
                              transaction.amount_cents > 0
                                ? "text-emerald-700"
                                : "text-red-700"
                            }`}
                          >
                            {transaction.amount_cents > 0 ? "+" : "−"}
                            {formatCents(Math.abs(transaction.amount_cents))}
                          </p>
                          <Badge
                            tone={
                              transaction.status === "matched"
                                ? "success"
                                : transaction.status === "ignored"
                                  ? "neutral"
                                  : "accent"
                            }
                            className="mt-1"
                          >
                            {transaction.status === "matched"
                              ? "Conciliado"
                              : transaction.status === "ignored"
                                ? "Ignorado"
                                : "Pendente"}
                          </Badge>
                        </div>
                      </div>

                      {transaction.status === "pending" ? (
                        <div className="mt-2 space-y-2">
                          {candidates.length === 0 ? (
                            <p className="text-xs text-muted">
                              Sem título em aberto com o mesmo valor e tipo.
                            </p>
                          ) : null}

                          {matching ? (
                            <div className="rounded-lg border border-line bg-canvas p-3">
                              <Field
                                label="Título para conciliar"
                                htmlFor={`match-${transaction.id}`}
                              >
                                <Select
                                  id={`match-${transaction.id}`}
                                  value={candidateId}
                                  onChange={(event) =>
                                    setCandidateId(event.target.value)
                                  }
                                >
                                  {candidates.map((entry) => (
                                    <option key={entry.id} value={entry.id}>
                                      {entry.description} · vence{" "}
                                      {formatDueDate(entry.due_date)}
                                    </option>
                                  ))}
                                </Select>
                              </Field>
                              <div className="mt-2 flex flex-wrap gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() =>
                                    handleMatch(transaction, candidateId)
                                  }
                                  disabled={actionBusy || !candidateId}
                                >
                                  {actionBusy ? "Conciliando…" : "Confirmar"}
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => setMatchingId(null)}
                                >
                                  Cancelar
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="button"
                                size="sm"
                                disabled={
                                  candidates.length === 0 || actionBusy
                                }
                                onClick={() => {
                                  setMatchingId(transaction.id);
                                  setCandidateId(candidates[0]?.id ?? "");
                                  setActionError(null);
                                }}
                              >
                                Conciliar
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                disabled={actionBusy}
                                onClick={() => handleIgnore(transaction)}
                              >
                                Ignorar
                              </Button>
                            </div>
                          )}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
