import type {
  LocalFinanceAccount,
  LocalFinanceEntry,
} from "@/lib/offline/db";

export function formatCents(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export function localToday(date = new Date()): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function formatDueDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value || "—";
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function isOverdue(
  dueDate: string,
  status: string,
  today = localToday(),
): boolean {
  return status === "open" && dueDate < today;
}

export type FinanceSummary = {
  openPayableCents: number;
  openReceivableCents: number;
  overdueCents: number;
  paidBalanceCents: number;
};

export function summarizeFinance(
  entries: LocalFinanceEntry[],
  today = localToday(),
): FinanceSummary {
  let openPayableCents = 0;
  let openReceivableCents = 0;
  let overdueCents = 0;
  let paidBalanceCents = 0;

  for (const entry of entries) {
    if (entry.status === "open") {
      if (entry.kind === "payable") openPayableCents += entry.amount_cents;
      else openReceivableCents += entry.amount_cents;
      if (entry.due_date < today) overdueCents += entry.amount_cents;
      continue;
    }

    if (entry.status === "paid") {
      paidBalanceCents +=
        entry.kind === "receivable"
          ? entry.amount_cents
          : -entry.amount_cents;
    }
  }

  return {
    openPayableCents,
    openReceivableCents,
    overdueCents,
    paidBalanceCents,
  };
}

const MONTH_LABELS = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

function monthKeyOfDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function paidMonthKey(paidAt: string): string {
  const date = new Date(paidAt);
  return Number.isNaN(date.getTime())
    ? paidAt.slice(0, 7)
    : monthKeyOfDate(date);
}

export function formatMonth(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return month || "—";
  const index = Number(match[2]) - 1;
  return `${MONTH_LABELS[index] ?? match[2]}/${match[1]}`;
}

export type CashFlowMonth = {
  month: string;
  realizedInCents: number;
  realizedOutCents: number;
  projectedInCents: number;
  projectedOutCents: number;
};

export function cashFlowByMonth(
  entries: LocalFinanceEntry[],
  options: {
    pastMonths?: number;
    futureMonths?: number;
    today?: Date;
  } = {},
): CashFlowMonth[] {
  const { pastMonths = 2, futureMonths = 5, today = new Date() } = options;
  const base = new Date(today.getFullYear(), today.getMonth(), 1);
  const months: CashFlowMonth[] = [];
  const byMonth = new Map<string, CashFlowMonth>();

  for (let offset = -pastMonths; offset <= futureMonths; offset += 1) {
    const date = new Date(base.getFullYear(), base.getMonth() + offset, 1);
    const month = monthKeyOfDate(date);
    const bucket: CashFlowMonth = {
      month,
      realizedInCents: 0,
      realizedOutCents: 0,
      projectedInCents: 0,
      projectedOutCents: 0,
    };
    months.push(bucket);
    byMonth.set(month, bucket);
  }

  for (const entry of entries) {
    if (entry.status === "paid") {
      if (!entry.paid_at) continue;
      const bucket = byMonth.get(paidMonthKey(entry.paid_at));
      if (!bucket) continue;
      if (entry.kind === "receivable") {
        bucket.realizedInCents += entry.amount_cents;
      } else {
        bucket.realizedOutCents += entry.amount_cents;
      }
      continue;
    }

    if (entry.status !== "open") continue;
    const bucket = byMonth.get(entry.due_date.slice(0, 7));
    if (!bucket) continue;
    if (entry.kind === "receivable") {
      bucket.projectedInCents += entry.amount_cents;
    } else {
      bucket.projectedOutCents += entry.amount_cents;
    }
  }

  return months;
}

export function cashPosition(
  accounts: LocalFinanceAccount[],
  entries: LocalFinanceEntry[],
): number {
  let balance = accounts
    .filter((account) => account.is_active)
    .reduce((total, account) => total + account.opening_balance_cents, 0);

  for (const entry of entries) {
    if (entry.status !== "paid") continue;
    balance +=
      entry.kind === "receivable" ? entry.amount_cents : -entry.amount_cents;
  }

  return balance;
}

export function projectedBalance(
  accounts: LocalFinanceAccount[],
  entries: LocalFinanceEntry[],
  options: { days?: number; today?: Date } = {},
): number {
  const { days = 30, today = new Date() } = options;
  const cutoffDate = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() + days,
  );
  const cutoff = localToday(cutoffDate);
  let balance = cashPosition(accounts, entries);

  for (const entry of entries) {
    if (entry.status !== "open" || entry.due_date > cutoff) continue;
    balance +=
      entry.kind === "receivable" ? entry.amount_cents : -entry.amount_cents;
  }

  return balance;
}
