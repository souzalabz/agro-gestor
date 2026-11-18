import type { LocalFinanceEntry } from "@/lib/offline/db";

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
