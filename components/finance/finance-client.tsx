"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { CheckCircle2, RefreshCw, Wallet } from "lucide-react";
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
  cashFlowByMonth,
  cashPosition,
  formatCents,
  formatDueDate,
  formatMonth,
  isOverdue,
  localToday,
  projectedBalance,
  summarizeFinance,
} from "@/lib/finance";
import {
  getOfflineDb,
  type FinanceKind,
  type LocalCostCenter,
  type LocalFarm,
  type LocalField,
  type LocalFinanceAccount,
  type LocalFinanceEntry,
  type LocalLot,
} from "@/lib/offline/db";
import {
  getSyncSnapshot,
  recordCostCenter,
  recordFinanceAccount,
  recordFinanceEntry,
  settleFinanceEntry,
  syncNow,
  type SyncSnapshot,
} from "@/lib/offline/sync";

type FinanceData = {
  farms: LocalFarm[];
  fields: LocalField[];
  lots: LocalLot[];
  accounts: LocalFinanceAccount[];
  centers: LocalCostCenter[];
  entries: LocalFinanceEntry[];
  snapshot: SyncSnapshot;
};

type EntryFilter = "all" | "open" | "paid" | "payable" | "receivable";

const CATEGORY_SUGGESTIONS = [
  "Insumos",
  "Combustível",
  "Mão de obra",
  "Manutenção",
  "Arrendamento",
  "Venda de grãos",
  "Venda de gado",
  "Outros",
];

const FILTER_LABELS: Record<EntryFilter, string> = {
  all: "Todos",
  open: "Em aberto",
  paid: "Liquidadas",
  payable: "A pagar",
  receivable: "A receber",
};

function today(): string {
  return localToday();
}

function parseAmountToCents(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  const normalized = trimmed.includes(",")
    ? trimmed.replace(/\./g, "").replace(",", ".")
    : trimmed;
  const number = Number(normalized);
  if (!Number.isFinite(number)) return null;
  return Math.round(number * 100);
}

export function FinanceClient({ canManage }: { canManage: boolean }) {
  const [data, setData] = useState<FinanceData | null>(null);
  const [filter, setFilter] = useState<EntryFilter>("all");

  const [kind, setKind] = useState<FinanceKind>("payable");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState(today());
  const [farmId, setFarmId] = useState("");
  const [centerId, setCenterId] = useState("");
  const [category, setCategory] = useState("");
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [accountName, setAccountName] = useState("");
  const [accountKind, setAccountKind] = useState<"cash" | "bank">("bank");
  const [accountOpening, setAccountOpening] = useState("");
  const [accountMessage, setAccountMessage] = useState<string | null>(null);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [accountBusy, setAccountBusy] = useState(false);

  const [centerName, setCenterName] = useState("");
  const [centerFarmId, setCenterFarmId] = useState("");
  const [centerFieldId, setCenterFieldId] = useState("");
  const [centerLotId, setCenterLotId] = useState("");
  const [centerSeason, setCenterSeason] = useState("");
  const [centerKind, setCenterKind] = useState<
    "general" | "field" | "lot" | "activity"
  >("general");
  const [centerMessage, setCenterMessage] = useState<string | null>(null);
  const [centerError, setCenterError] = useState<string | null>(null);
  const [centerBusy, setCenterBusy] = useState(false);

  const [settlingId, setSettlingId] = useState<string | null>(null);
  const [settleAccountId, setSettleAccountId] = useState("");
  const [settleBusy, setSettleBusy] = useState(false);
  const [settleError, setSettleError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const db = getOfflineDb();
    const [farms, fields, lots, accounts, centers, entries, snapshot] =
      await Promise.all([
        db.farms.orderBy("name").toArray(),
        db.fields.toArray(),
        db.lots.orderBy("name").toArray(),
        db.financeAccounts.orderBy("name").toArray(),
        db.costCenters.orderBy("name").toArray(),
        db.financeEntries.toArray(),
        getSyncSnapshot(),
      ]);

    fields.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    setData({ farms, fields, lots, accounts, centers, entries, snapshot });
    setFarmId((current) => current || farms[0]?.id || "");
    setCenterFarmId((current) => current || farms[0]?.id || "");
    setSettleAccountId((current) => current || accounts[0]?.id || "");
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
    () => summarizeFinance(data?.entries ?? []),
    [data],
  );

  const cashFlow = useMemo(
    () => cashFlowByMonth(data?.entries ?? []),
    [data],
  );
  const currentMonth = localToday().slice(0, 7);
  const currentFlow = cashFlow.find((month) => month.month === currentMonth);
  const monthNet =
    (currentFlow?.realizedInCents ?? 0) -
    (currentFlow?.realizedOutCents ?? 0);
  const cashBalance = cashPosition(
    data?.accounts ?? [],
    data?.entries ?? [],
  );
  const projected = projectedBalance(
    data?.accounts ?? [],
    data?.entries ?? [],
  );

  const farmNames = useMemo(
    () => new Map((data?.farms ?? []).map((farm) => [farm.id, farm.name])),
    [data],
  );
  const centerNames = useMemo(
    () => new Map((data?.centers ?? []).map((center) => [center.id, center.name])),
    [data],
  );
  const accountNames = useMemo(
    () =>
      new Map((data?.accounts ?? []).map((account) => [account.id, account.name])),
    [data],
  );

  const centerFields = (data?.fields ?? []).filter(
    (field) => field.farm_id === centerFarmId,
  );
  const centerLots = (data?.lots ?? []).filter(
    (lot) => lot.farm_id === centerFarmId,
  );

  const visibleEntries = useMemo(() => {
    const entries = [...(data?.entries ?? [])];
    const filtered = entries.filter((entry) => {
      if (filter === "open") return entry.status === "open";
      if (filter === "paid") return entry.status === "paid";
      if (filter === "payable") return entry.kind === "payable";
      if (filter === "receivable") return entry.kind === "receivable";
      return true;
    });

    return filtered.sort((a, b) => {
      const aOpen = a.status === "open" ? 0 : 1;
      const bOpen = b.status === "open" ? 0 : 1;
      if (aOpen !== bOpen) return aOpen - bOpen;
      return a.due_date.localeCompare(b.due_date);
    });
  }, [data, filter]);

  async function handleEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setError(null);

    const cents = parseAmountToCents(amount);
    if (description.trim().length === 0) {
      setError("Descreva a conta (ex.: adubo da safra).");
      return;
    }
    if (cents === null || cents <= 0) {
      setError("Informe um valor maior que zero.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      setError("Informe o vencimento.");
      return;
    }

    setBusy(true);
    try {
      await recordFinanceEntry({
        kind,
        description,
        amountCents: cents,
        dueDate,
        farmId: farmId || null,
        costCenterId: centerId || null,
        category: category || null,
        notes: notes || null,
      });
      setDescription("");
      setAmount("");
      setCategory("");
      setNotes("");
      setMessage("Conta registrada neste aparelho.");
      await load();
    } catch {
      setError("Não foi possível salvar a conta.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAccountMessage(null);
    setAccountError(null);

    if (accountName.trim().length === 0) {
      setAccountError("Dê um nome à conta (ex.: Banco do Brasil).");
      return;
    }

    const opening =
      accountOpening.trim().length === 0 ? 0 : parseAmountToCents(accountOpening);
    if (opening === null || opening < 0) {
      setAccountError("Saldo inicial inválido.");
      return;
    }

    setAccountBusy(true);
    try {
      await recordFinanceAccount({
        name: accountName,
        kind: accountKind,
        openingBalanceCents: opening,
      });
      setAccountName("");
      setAccountOpening("");
      setAccountMessage("Conta criada neste aparelho.");
      await load();
    } catch {
      setAccountError("Não foi possível criar a conta.");
    } finally {
      setAccountBusy(false);
    }
  }

  async function handleCenter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCenterMessage(null);
    setCenterError(null);

    if (centerName.trim().length === 0) {
      setCenterError("Dê um nome ao centro de custo.");
      return;
    }

    setCenterBusy(true);
    try {
      await recordCostCenter({
        name: centerName,
        farmId: centerFarmId || null,
        fieldId: centerFieldId || null,
        lotId: centerLotId || null,
        seasonLabel: centerSeason || null,
        kind: centerKind,
      });
      setCenterName("");
      setCenterFieldId("");
      setCenterLotId("");
      setCenterSeason("");
      setCenterMessage("Centro de custo criado neste aparelho.");
      await load();
    } catch {
      setCenterError("Não foi possível criar o centro de custo.");
    } finally {
      setCenterBusy(false);
    }
  }

  async function handleSettle(entryId: string) {
    setSettleBusy(true);
    setSettleError(null);
    setMessage(null);
    try {
      await settleFinanceEntry({
        entryId,
        accountId: settleAccountId || null,
      });
      setSettlingId(null);
      setMessage("Conta liquidada neste aparelho.");
      await load();
    } catch {
      setSettleError("Não foi possível liquidar a conta.");
    } finally {
      setSettleBusy(false);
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
          Carregando o financeiro deste aparelho…
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          label="A pagar"
          value={formatCents(summary.openPayableCents)}
          hint="Contas em aberto"
          tone="danger"
        />
        <SummaryCard
          label="A receber"
          value={formatCents(summary.openReceivableCents)}
          hint="Contas em aberto"
          tone="success"
        />
        <SummaryCard
          label="Vencido"
          value={formatCents(summary.overdueCents)}
          hint="Em aberto e fora do prazo"
          tone={summary.overdueCents > 0 ? "danger" : "neutral"}
        />
        <SummaryCard
          label="Saldo liquidado"
          value={formatCents(summary.paidBalanceCents)}
          hint="Recebido menos pago"
          tone={summary.paidBalanceCents >= 0 ? "success" : "danger"}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Fluxo de caixa</CardTitle>
          <CardDescription>
            Realizado pelas contas liquidadas; projetado pelos vencimentos em
            aberto. Meses anteriores podem mostrar pendências vencidas.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                Saldo em caixa
              </p>
              <p className="mt-1 text-lg font-semibold tabular-nums">
                {formatCents(cashBalance)}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                Realizado no mês
              </p>
              <p
                className={`mt-1 text-lg font-semibold tabular-nums ${
                  monthNet >= 0 ? "text-emerald-700" : "text-red-700"
                }`}
              >
                {formatCents(monthNet)}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted">
                Projeção 30 dias
              </p>
              <p
                className={`mt-1 text-lg font-semibold tabular-nums ${
                  projected >= 0 ? "text-emerald-700" : "text-red-700"
                }`}
              >
                {formatCents(projected)}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                  <th className="py-2 pr-3 font-medium">Mês</th>
                  <th className="py-2 pr-3 font-medium">Entradas</th>
                  <th className="py-2 pr-3 font-medium">Saídas</th>
                  <th className="py-2 pr-3 font-medium">Realizado</th>
                  <th className="py-2 font-medium">Projetado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {cashFlow.map((month) => {
                  const realized =
                    month.realizedInCents - month.realizedOutCents;
                  const projection =
                    month.projectedInCents - month.projectedOutCents;

                  return (
                    <tr key={month.month}>
                      <td className="py-2 pr-3">
                        <span className="font-medium">
                          {formatMonth(month.month)}
                        </span>
                        {month.month === currentMonth ? (
                          <Badge tone="brand" className="ml-2">
                            atual
                          </Badge>
                        ) : null}
                      </td>
                      <td className="py-2 pr-3 tabular-nums text-emerald-700">
                        {formatCents(month.realizedInCents)}
                      </td>
                      <td className="py-2 pr-3 tabular-nums text-red-700">
                        {formatCents(month.realizedOutCents)}
                      </td>
                      <td
                        className={`py-2 pr-3 tabular-nums ${
                          realized >= 0 ? "text-emerald-700" : "text-red-700"
                        }`}
                      >
                        {formatCents(realized)}
                      </td>
                      <td
                        className={`py-2 tabular-nums ${
                          projection >= 0 ? "text-muted" : "text-red-700"
                        }`}
                      >
                        {formatCents(projection)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-[0.95fr_1.05fr]">
        <div className="space-y-4">
          {canManage ? (
            <Card>
              <CardHeader>
                <CardTitle>Nova conta</CardTitle>
                <CardDescription>
                  A pagar ou a receber, com vencimento, fazenda e centro de
                  custo.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleEntry} className="space-y-4">
                  <div className="grid grid-cols-2 gap-2" role="group" aria-label="Tipo de conta">
                    <Button
                      type="button"
                      variant={kind === "payable" ? "primary" : "secondary"}
                      onClick={() => setKind("payable")}
                    >
                      A pagar
                    </Button>
                    <Button
                      type="button"
                      variant={kind === "receivable" ? "primary" : "secondary"}
                      onClick={() => setKind("receivable")}
                    >
                      A receber
                    </Button>
                  </div>

                  <Field label="Descrição" htmlFor="financeDescription" required>
                    <Input
                      id="financeDescription"
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      placeholder="Ex.: Adubo da soja"
                      maxLength={300}
                    />
                  </Field>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Valor (R$)" htmlFor="financeAmount" required>
                      <Input
                        id="financeAmount"
                        inputMode="decimal"
                        value={amount}
                        onChange={(event) => setAmount(event.target.value)}
                        placeholder="1.500,00"
                      />
                    </Field>

                    <Field label="Vencimento" htmlFor="financeDueDate" required>
                      <Input
                        id="financeDueDate"
                        type="date"
                        value={dueDate}
                        onChange={(event) => setDueDate(event.target.value)}
                      />
                    </Field>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Fazenda" htmlFor="financeFarm">
                      <Select
                        id="financeFarm"
                        value={farmId}
                        onChange={(event) => setFarmId(event.target.value)}
                      >
                        <option value="">Toda a organização</option>
                        {data.farms.map((farm) => (
                          <option key={farm.id} value={farm.id}>
                            {farm.name}
                          </option>
                        ))}
                      </Select>
                    </Field>

                    <Field label="Centro de custo" htmlFor="financeCenter">
                      <Select
                        id="financeCenter"
                        value={centerId}
                        onChange={(event) => setCenterId(event.target.value)}
                      >
                        <option value="">Sem centro</option>
                        {data.centers.map((center) => (
                          <option key={center.id} value={center.id}>
                            {center.name}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>

                  <Field label="Categoria" htmlFor="financeCategory">
                    <Input
                      id="financeCategory"
                      value={category}
                      onChange={(event) => setCategory(event.target.value)}
                      placeholder="Ex.: Insumos"
                      list="finance-category-options"
                      maxLength={60}
                    />
                    <datalist id="finance-category-options">
                      {CATEGORY_SUGGESTIONS.map((option) => (
                        <option key={option} value={option} />
                      ))}
                    </datalist>
                  </Field>

                  <Field label="Observações" htmlFor="financeNotes">
                    <Textarea
                      id="financeNotes"
                      value={notes}
                      onChange={(event) => setNotes(event.target.value)}
                      placeholder="Nota fiscal, fornecedor, parcelamento…"
                      maxLength={1000}
                    />
                  </Field>

                  {error ? <Alert tone="error">{error}</Alert> : null}
                  {message ? <Alert tone="success">{message}</Alert> : null}

                  <Button type="submit" disabled={busy} className="w-full">
                    <Wallet className="size-4" aria-hidden />
                    {busy ? "Salvando…" : "Registrar conta"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : (
            <Alert tone="info">
              Seu papel permite consultar o financeiro, mas não criar ou
              liquidar contas.
            </Alert>
          )}

          {canManage ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Conta de caixa</CardTitle>
                  <CardDescription>Caixa ou banco.</CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleAccount} className="space-y-3">
                    <Field label="Nome" htmlFor="accountName" required>
                      <Input
                        id="accountName"
                        value={accountName}
                        onChange={(event) => setAccountName(event.target.value)}
                        placeholder="Ex.: Banco do Brasil"
                        maxLength={120}
                      />
                    </Field>

                    <Field label="Tipo" htmlFor="accountKind" required>
                      <Select
                        id="accountKind"
                        value={accountKind}
                        onChange={(event) =>
                          setAccountKind(event.target.value as "cash" | "bank")
                        }
                      >
                        <option value="bank">Banco</option>
                        <option value="cash">Caixa</option>
                      </Select>
                    </Field>

                    <Field label="Saldo inicial (R$)" htmlFor="accountOpening">
                      <Input
                        id="accountOpening"
                        inputMode="decimal"
                        value={accountOpening}
                        onChange={(event) =>
                          setAccountOpening(event.target.value)
                        }
                        placeholder="0,00"
                      />
                    </Field>

                    {accountError ? (
                      <Alert tone="error">{accountError}</Alert>
                    ) : null}
                    {accountMessage ? (
                      <Alert tone="success">{accountMessage}</Alert>
                    ) : null}

                    <Button type="submit" variant="secondary" disabled={accountBusy}>
                      {accountBusy ? "Criando…" : "Criar conta"}
                    </Button>
                  </form>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Centro de custo</CardTitle>
                  <CardDescription>
                    Agrupe despesas por safra, talhão ou atividade.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleCenter} className="space-y-3">
                    <Field label="Nome" htmlFor="centerName" required>
                      <Input
                        id="centerName"
                        value={centerName}
                        onChange={(event) => setCenterName(event.target.value)}
                        placeholder="Ex.: Lavoura 25/26"
                        maxLength={120}
                      />
                    </Field>

                    <Field label="Fazenda" htmlFor="centerFarm">
                      <Select
                        id="centerFarm"
                        value={centerFarmId}
                        onChange={(event) => {
                          setCenterFarmId(event.target.value);
                          setCenterFieldId("");
                          setCenterLotId("");
                        }}
                      >
                        <option value="">Toda a organização</option>
                        {data.farms.map((farm) => (
                          <option key={farm.id} value={farm.id}>
                            {farm.name}
                          </option>
                        ))}
                      </Select>
                    </Field>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field
                        label="Talhão"
                        htmlFor="centerField"
                        hint="Opcional. Liga o custo ao custo/ha do talhão."
                      >
                        <Select
                          id="centerField"
                          value={centerFieldId}
                          onChange={(event) =>
                            setCenterFieldId(event.target.value)
                          }
                          disabled={centerFields.length === 0}
                        >
                          <option value="">Sem talhão</option>
                          {centerFields.map((field) => (
                            <option key={field.id} value={field.id}>
                              {field.name}
                            </option>
                          ))}
                        </Select>
                      </Field>

                      <Field
                        label="Lote"
                        htmlFor="centerLot"
                        hint="Opcional. Prepara o custo por arroba do lote."
                      >
                        <Select
                          id="centerLot"
                          value={centerLotId}
                          onChange={(event) => setCenterLotId(event.target.value)}
                          disabled={centerLots.length === 0}
                        >
                          <option value="">Sem lote</option>
                          {centerLots.map((lot) => (
                            <option key={lot.id} value={lot.id}>
                              {lot.name}
                            </option>
                          ))}
                        </Select>
                      </Field>
                    </div>

                    <Field
                      label="Safra"
                      htmlFor="centerSeason"
                      hint="Opcional. Agrupa a margem por safra."
                    >
                      <Input
                        id="centerSeason"
                        value={centerSeason}
                        onChange={(event) => setCenterSeason(event.target.value)}
                        placeholder="Ex.: Soja 25/26"
                        maxLength={120}
                      />
                    </Field>

                    <Field label="Tipo" htmlFor="centerKind" required>
                      <Select
                        id="centerKind"
                        value={centerKind}
                        onChange={(event) =>
                          setCenterKind(
                            event.target.value as
                              | "general"
                              | "field"
                              | "lot"
                              | "activity",
                          )
                        }
                      >
                        <option value="general">Geral</option>
                        <option value="field">Lavoura</option>
                        <option value="lot">Lote</option>
                        <option value="activity">Atividade</option>
                      </Select>
                    </Field>

                    {centerError ? <Alert tone="error">{centerError}</Alert> : null}
                    {centerMessage ? (
                      <Alert tone="success">{centerMessage}</Alert>
                    ) : null}

                    <Button type="submit" variant="secondary" disabled={centerBusy}>
                      {centerBusy ? "Criando…" : "Criar centro"}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </div>
          ) : null}

          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-2 pt-5">
              <div className="text-xs text-muted">
                {data.entries.length} conta(s) ·{" "}
                {data.accounts.length} conta(s) de caixa ·{" "}
                {data.snapshot.pending} pendente(s)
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Contas</CardTitle>
                <CardDescription>
                  Em aberto primeiro, ordenadas pelo vencimento.
                </CardDescription>
              </div>
              <Select
                aria-label="Filtrar contas"
                className="h-9 w-auto"
                value={filter}
                onChange={(event) => setFilter(event.target.value as EntryFilter)}
              >
                {(Object.keys(FILTER_LABELS) as EntryFilter[]).map((option) => (
                  <option key={option} value={option}>
                    {FILTER_LABELS[option]}
                  </option>
                ))}
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {visibleEntries.length === 0 ? (
              <EmptyState
                title="Nenhuma conta nesse filtro"
                description="Registre uma conta a pagar ou a receber para começar."
                className="px-3 py-8"
              />
            ) : (
              <ul className="divide-y divide-line">
                {visibleEntries.map((entry) => {
                  const overdue = isOverdue(entry.due_date, entry.status);

                  return (
                    <li key={entry.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {entry.description}
                          </p>
                          <p className="mt-0.5 text-xs text-muted">
                            {entry.kind === "payable" ? "A pagar" : "A receber"}
                            {entry.category ? ` · ${entry.category}` : ""}
                            {entry.farm_id
                              ? ` · ${farmNames.get(entry.farm_id) ?? "Fazenda"}`
                              : " · Organização"}
                            {entry.cost_center_id
                              ? ` · ${centerNames.get(entry.cost_center_id) ?? "Centro"}`
                              : ""}
                          </p>
                          <p className="mt-1 text-[11px] text-muted">
                            Vence em {formatDueDate(entry.due_date)}
                            {entry.paid_at
                              ? ` · liquidada em ${formatDueDate(entry.paid_at)}`
                              : ""}
                            {entry.account_id
                              ? ` · ${accountNames.get(entry.account_id) ?? "Conta"}`
                              : ""}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-sm font-medium">
                            {formatCents(entry.amount_cents)}
                          </p>
                          <div className="mt-1 flex flex-wrap justify-end gap-1">
                            <Badge
                              tone={
                                entry.kind === "receivable"
                                  ? "success"
                                  : "brand"
                              }
                            >
                              {entry.kind === "receivable" ? "Receber" : "Pagar"}
                            </Badge>
                            {entry.status === "paid" ? (
                              <Badge tone="neutral">Liquidada</Badge>
                            ) : overdue ? (
                              <Badge tone="danger">Vencida</Badge>
                            ) : (
                              <Badge tone="accent">Em aberto</Badge>
                            )}
                          </div>
                        </div>
                      </div>

                      {canManage && entry.status === "open" ? (
                        settlingId === entry.id ? (
                          <div className="mt-3 space-y-2 rounded-lg border border-line bg-canvas p-3">
                            <Field
                              label="Conta de caixa"
                              htmlFor={`settle-${entry.id}`}
                            >
                              <Select
                                id={`settle-${entry.id}`}
                                value={settleAccountId}
                                onChange={(event) =>
                                  setSettleAccountId(event.target.value)
                                }
                              >
                                <option value="">Sem conta vinculada</option>
                                {data.accounts.map((account) => (
                                  <option key={account.id} value={account.id}>
                                    {account.name}
                                  </option>
                                ))}
                              </Select>
                            </Field>
                            {settleError ? (
                              <Alert tone="error">{settleError}</Alert>
                            ) : null}
                            <div className="flex gap-2">
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => handleSettle(entry.id)}
                                disabled={settleBusy}
                              >
                                <CheckCircle2 className="size-4" aria-hidden />
                                {settleBusy ? "Liquidando…" : "Confirmar"}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => setSettlingId(null)}
                              >
                                Cancelar
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            className="mt-2"
                            onClick={() => {
                              setSettlingId(entry.id);
                              setSettleError(null);
                              setSettleAccountId(
                                entry.account_id ?? data.accounts[0]?.id ?? "",
                              );
                            }}
                          >
                            <CheckCircle2 className="size-4" aria-hidden />
                            Liquidar
                          </Button>
                        )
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

function SummaryCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint: string;
  tone: "brand" | "accent" | "neutral" | "danger" | "success";
}) {
  return (
    <Card>
      <CardContent className="pt-5">
        <p className="text-xs font-medium uppercase tracking-wide text-muted">
          {label}
        </p>
        <p className="mt-1 text-xl font-semibold">{value}</p>
        <Badge tone={tone} className="mt-2">
          {hint}
        </Badge>
      </CardContent>
    </Card>
  );
}