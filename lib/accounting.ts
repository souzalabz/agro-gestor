import type {
  LocalCostCenter,
  LocalFarm,
  LocalFinanceAccount,
  LocalFinanceEntry,
} from "@/lib/offline/db";

export const ACCOUNTING_ACCOUNTS = {
  receivable: "1.1.01 Clientes / contas a receber",
  bank: "1.1.03 Caixa e bancos",
  payable: "2.1.01 Fornecedores / contas a pagar",
  revenue: "3.1.01 Receitas",
  expense: "4.1.01 Despesas operacionais",
} as const;

export type JournalRegime = "accrual" | "cash";

export type JournalRow = {
  id: string;
  date: string;
  description: string;
  debitAccount: string;
  creditAccount: string;
  amountCents: number;
  farmName: string;
  centerName: string;
  category: string | null;
  bankAccount: string | null;
  status: string;
};

export type JournalInput = {
  entries: LocalFinanceEntry[];
  farms: LocalFarm[];
  centers: LocalCostCenter[];
  accounts: LocalFinanceAccount[];
};

function datePart(value: string | null | undefined): string {
  return (value ?? "").slice(0, 10);
}

function farmNameOf(
  entry: LocalFinanceEntry,
  farms: LocalFarm[],
): string {
  return entry.farm_id
    ? farms.find((farm) => farm.id === entry.farm_id)?.name ?? "Fazenda"
    : "Organização";
}

function centerNameOf(
  entry: LocalFinanceEntry,
  centers: LocalCostCenter[],
): string {
  return entry.cost_center_id
    ? centers.find((center) => center.id === entry.cost_center_id)?.name ??
        "Centro"
    : "—";
}

export function accrualJournal(input: JournalInput): JournalRow[] {
  return input.entries
    .filter((entry) => entry.status !== "canceled")
    .map((entry) => {
      const isReceivable = entry.kind === "receivable";
      return {
        id: entry.id,
        date: datePart(entry.due_date),
        description: entry.description,
        debitAccount: isReceivable
          ? ACCOUNTING_ACCOUNTS.receivable
          : ACCOUNTING_ACCOUNTS.expense,
        creditAccount: isReceivable
          ? ACCOUNTING_ACCOUNTS.revenue
          : ACCOUNTING_ACCOUNTS.payable,
        amountCents: entry.amount_cents,
        farmName: farmNameOf(entry, input.farms),
        centerName: centerNameOf(entry, input.centers),
        category: entry.category,
        bankAccount: null,
        status: entry.status,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function cashJournal(input: JournalInput): JournalRow[] {
  return input.entries
    .filter((entry) => entry.status === "paid" && entry.paid_at)
    .map((entry) => {
      const isReceivable = entry.kind === "receivable";
      const account = entry.account_id
        ? input.accounts.find((item) => item.id === entry.account_id)?.name ??
          "Caixa"
        : "Caixa";
      return {
        id: entry.id,
        date: datePart(entry.paid_at),
        description: entry.description,
        debitAccount: isReceivable
          ? ACCOUNTING_ACCOUNTS.bank
          : ACCOUNTING_ACCOUNTS.payable,
        creditAccount: isReceivable
          ? ACCOUNTING_ACCOUNTS.receivable
          : ACCOUNTING_ACCOUNTS.bank,
        amountCents: entry.amount_cents,
        farmName: farmNameOf(entry, input.farms),
        centerName: centerNameOf(entry, input.centers),
        category: entry.category,
        bankAccount: account,
        status: entry.status,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function journalMonthOptions(
  input: JournalInput,
  regime: JournalRegime,
): string[] {
  const rows = regime === "cash" ? cashJournal(input) : accrualJournal(input);
  return Array.from(new Set(rows.map((row) => row.date.slice(0, 7)))).sort(
    (a, b) => b.localeCompare(a),
  );
}

export function filterJournalByMonth(
  rows: JournalRow[],
  month: string,
): JournalRow[] {
  if (!month) return rows;
  return rows.filter((row) => row.date.startsWith(month));
}

export function journalTotals(rows: JournalRow[]): {
  debitCents: number;
  creditCents: number;
} {
  return {
    debitCents: rows.reduce((total, row) => total + row.amountCents, 0),
    creditCents: rows.reduce((total, row) => total + row.amountCents, 0),
  };
}
