"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, RefreshCw } from "lucide-react";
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
import { Field, Select } from "@/components/ui/field";
import {
  accrualJournal,
  cashJournal,
  filterJournalByMonth,
  journalMonthOptions,
  journalTotals,
  type JournalRegime,
} from "@/lib/accounting";
import { formatMonth } from "@/lib/finance";
import {
  dateOnlyBr,
  moneyBr,
  toCsv,
} from "@/lib/reports";
import {
  getOfflineDb,
  type LocalCostCenter,
  type LocalFarm,
  type LocalFinanceAccount,
  type LocalFinanceEntry,
} from "@/lib/offline/db";
import {
  getSyncSnapshot,
  syncNow,
  type SyncSnapshot,
} from "@/lib/offline/sync";

type AccountingData = {
  farms: LocalFarm[];
  centers: LocalCostCenter[];
  accounts: LocalFinanceAccount[];
  entries: LocalFinanceEntry[];
  snapshot: SyncSnapshot;
};

const REGIME_LABELS: Record<JournalRegime, string> = {
  accrual: "Competência",
  cash: "Caixa",
};

export function AccountingClient() {
  const [data, setData] = useState<AccountingData | null>(null);
  const [regime, setRegime] = useState<JournalRegime>("accrual");
  const [month, setMonth] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const db = getOfflineDb();
    const [farms, centers, accounts, entries, snapshot] = await Promise.all([
      db.farms.orderBy("name").toArray(),
      db.costCenters.orderBy("name").toArray(),
      db.financeAccounts.orderBy("name").toArray(),
      db.financeEntries.toArray(),
      getSyncSnapshot(),
    ]);

    setData({ farms, centers, accounts, entries, snapshot });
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

  const input = useMemo(
    () => ({
      farms: data?.farms ?? [],
      centers: data?.centers ?? [],
      accounts: data?.accounts ?? [],
      entries: data?.entries ?? [],
    }),
    [data],
  );

  const months = useMemo(
    () => journalMonthOptions(input, regime),
    [input, regime],
  );

  const allRows = useMemo(
    () => (regime === "cash" ? cashJournal(input) : accrualJournal(input)),
    [input, regime],
  );

  const rows = useMemo(
    () => filterJournalByMonth(allRows, month),
    [allRows, month],
  );

  const totals = journalTotals(rows);
  const balanced = totals.debitCents === totals.creditCents;

  function download() {
    const csv = toCsv(
      [
        "Data",
        "Histórico",
        "Débito",
        "Crédito",
        "Valor (R$)",
        "Fazenda",
        "Centro de custo",
        "Categoria",
        "Conta bancária",
        "Status",
      ],
      rows.map((row) => [
        dateOnlyBr(row.date),
        row.description,
        row.debitAccount,
        row.creditAccount,
        moneyBr(row.amountCents),
        row.farmName,
        row.centerName,
        row.category ?? "—",
        row.bankAccount ?? "—",
        row.status === "paid"
          ? "Paga"
          : row.status === "open"
            ? "Em aberto"
            : row.status,
      ]),
    );

    const blob = new Blob(["\ufeff", csv], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `livro-${regime === "cash" ? "caixa" : "competencia"}${
      month ? `-${month}` : ""
    }.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setMessage(`${rows.length} linha(s) exportada(s).`);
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
          Preparando a exportação contábil deste aparelho…
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Alert tone="info">
        <strong>Competência</strong> lança despesas e receitas pelo vencimento.{" "}
        <strong>Caixa</strong> lança somente o que foi pago ou recebido, com a
        conta bancária. As contas são sugestões padrão; ajuste no seu plano de
        contas ao importar no contábil.
      </Alert>

      {message ? <Alert tone="success">{message}</Alert> : null}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex gap-2">
          {(Object.keys(REGIME_LABELS) as JournalRegime[]).map((option) => (
            <Button
              key={option}
              type="button"
              size="sm"
              variant={regime === option ? "primary" : "secondary"}
              onClick={() => {
                setRegime(option);
                setMonth("");
                setMessage(null);
              }}
            >
              {REGIME_LABELS[option]}
            </Button>
          ))}
        </div>

        <div className="w-44">
          <Field label="Período" htmlFor="accountingMonth">
            <Select
              id="accountingMonth"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
            >
              <option value="">Todos</option>
              {months.map((option) => (
                <option key={option} value={option}>
                  {formatMonth(option)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard label="Lançamentos" value={String(rows.length)} />
        <SummaryCard label="Débito" value={moneyBr(totals.debitCents)} />
        <SummaryCard label="Crédito" value={moneyBr(totals.creditCents)} />
        <SummaryCard
          label="Conferência"
          value={balanced ? "Balanceado" : "Diferença"}
          danger={!balanced}
        />
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Livro {REGIME_LABELS[regime].toLowerCase()}</CardTitle>
              <CardDescription>
                {rows.length} linha(s)
                {month ? ` em ${formatMonth(month)}` : " no histórico"} · CSV
                para o contador.
              </CardDescription>
            </div>
            <Button type="button" size="sm" onClick={download} disabled={rows.length === 0}>
              <Download className="size-4" aria-hidden />
              Baixar CSV
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">
              Nenhum lançamento neste regime/período.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                    <th className="py-2 pr-3 font-medium">Data</th>
                    <th className="py-2 pr-3 font-medium">Histórico</th>
                    <th className="py-2 pr-3 font-medium">Débito</th>
                    <th className="py-2 pr-3 font-medium">Crédito</th>
                    <th className="py-2 pr-3 font-medium">Valor</th>
                    <th className="py-2 font-medium">Origem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.slice(0, 30).map((row) => (
                    <tr key={row.id}>
                      <td className="whitespace-nowrap py-2 pr-3 text-xs">
                        {dateOnlyBr(row.date)}
                      </td>
                      <td className="py-2 pr-3">
                        <p className="font-medium">{row.description}</p>
                        <p className="text-xs text-muted">
                          {row.category ?? "sem categoria"}
                        </p>
                      </td>
                      <td className="py-2 pr-3 text-xs">{row.debitAccount}</td>
                      <td className="py-2 pr-3 text-xs">{row.creditAccount}</td>
                      <td className="py-2 pr-3 whitespace-nowrap tabular-nums">
                        {moneyBr(row.amountCents)}
                      </td>
                      <td className="py-2 text-xs text-muted">
                        {row.farmName}
                        {row.centerName !== "—" ? ` · ${row.centerName}` : ""}
                        {row.bankAccount ? ` · ${row.bankAccount}` : ""}
                        <Badge
                          tone={row.status === "paid" ? "success" : "accent"}
                          className="ml-2"
                        >
                          {row.status === "paid" ? "Paga" : "Em aberto"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {rows.length > 30 ? (
            <p className="mt-3 text-xs text-muted">
              Prévia com 30 linhas. O CSV inclui todas as {rows.length}.
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-2 pt-5">
          <div className="text-xs text-muted">
            {data.entries.length} conta(s) no espelho local ·{" "}
            {data.snapshot.pending} pendente(s)
            <Link
              href="/financeiro/conciliacao"
              className="ml-2 font-medium text-brand-700 hover:text-brand-800"
            >
              Conciliação OFX
            </Link>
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
