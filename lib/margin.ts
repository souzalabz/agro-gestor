import type {
  LocalCostCenter,
  LocalFinanceEntry,
  LocalLot,
} from "@/lib/offline/db";

function isRevenue(entry: LocalFinanceEntry): boolean {
  return entry.kind === "receivable" && entry.status !== "canceled";
}

function isCost(entry: LocalFinanceEntry): boolean {
  return entry.kind === "payable" && entry.status !== "canceled";
}

export type MarginRow = {
  key: string;
  label: string;
  revenueCents: number;
  costCents: number;
  marginCents: number;
  marginPercent: number | null;
  complete: boolean;
  entries: LocalFinanceEntry[];
};

export type MarginUnallocated = {
  revenueCents: number;
  costCents: number;
  count: number;
};

export type MarginResult = {
  rows: MarginRow[];
  unallocated: MarginUnallocated;
};

function buildRows(
  groups: Map<string, { label: string; entries: LocalFinanceEntry[] }>,
): MarginResult {
  return {
    rows: Array.from(groups.entries())
      .map(([key, group]) => {
        let revenueCents = 0;
        let costCents = 0;

        for (const entry of group.entries) {
          if (isRevenue(entry)) revenueCents += entry.amount_cents;
          if (isCost(entry)) costCents += entry.amount_cents;
        }

        const marginCents = revenueCents - costCents;
        const complete = revenueCents > 0 && costCents > 0;

        return {
          key,
          label: group.label,
          revenueCents,
          costCents,
          marginCents,
          marginPercent:
            revenueCents > 0
              ? Math.round((marginCents / revenueCents) * 1000) / 10
              : null,
          complete,
          entries: group.entries.sort((a, b) =>
            a.due_date.localeCompare(b.due_date),
          ),
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label, "pt-BR")),
    unallocated: { revenueCents: 0, costCents: 0, count: 0 },
  };
}

function addUnallocated(
  result: MarginResult,
  entries: LocalFinanceEntry[],
): MarginResult {
  for (const entry of entries) {
    if (isRevenue(entry)) {
      result.unallocated.revenueCents += entry.amount_cents;
    }
    if (isCost(entry)) {
      result.unallocated.costCents += entry.amount_cents;
    }
  }
  result.unallocated.count = entries.length;
  return result;
}

export function marginBySeason(
  centers: LocalCostCenter[],
  entries: LocalFinanceEntry[],
): MarginResult {
  const centerById = new Map(centers.map((center) => [center.id, center]));
  const groups = new Map<
    string,
    { label: string; entries: LocalFinanceEntry[] }
  >();
  const unallocated: LocalFinanceEntry[] = [];

  for (const entry of entries) {
    if (!isRevenue(entry) && !isCost(entry)) continue;
    const center = entry.cost_center_id
      ? centerById.get(entry.cost_center_id)
      : undefined;
    const season = center?.season_label?.trim();

    if (!center || !season) {
      unallocated.push(entry);
      continue;
    }

    const key = `season:${season.toLowerCase()}`;
    const group = groups.get(key) ?? { label: season, entries: [] };
    group.entries.push(entry);
    groups.set(key, group);
  }

  return addUnallocated(buildRows(groups), unallocated);
}

export function marginByLot(
  centers: LocalCostCenter[],
  lots: LocalLot[],
  entries: LocalFinanceEntry[],
): MarginResult {
  const centerById = new Map(centers.map((center) => [center.id, center]));
  const lotNames = new Map(lots.map((lot) => [lot.id, lot.name]));
  const groups = new Map<
    string,
    { label: string; entries: LocalFinanceEntry[] }
  >();
  const unallocated: LocalFinanceEntry[] = [];

  for (const entry of entries) {
    if (!isRevenue(entry) && !isCost(entry)) continue;
    const center = entry.cost_center_id
      ? centerById.get(entry.cost_center_id)
      : undefined;

    if (!center?.lot_id) {
      unallocated.push(entry);
      continue;
    }

    const key = `lot:${center.lot_id}`;
    const group = groups.get(key) ?? {
      label: lotNames.get(center.lot_id) ?? "Lote",
      entries: [],
    };
    group.entries.push(entry);
    groups.set(key, group);
  }

  return addUnallocated(buildRows(groups), unallocated);
}

export function marginByActivity(
  centers: LocalCostCenter[],
  entries: LocalFinanceEntry[],
): MarginResult {
  const centerById = new Map(centers.map((center) => [center.id, center]));
  const groups = new Map<
    string,
    { label: string; entries: LocalFinanceEntry[] }
  >();
  const unallocated: LocalFinanceEntry[] = [];

  for (const entry of entries) {
    if (!isRevenue(entry) && !isCost(entry)) continue;
    const center = entry.cost_center_id
      ? centerById.get(entry.cost_center_id)
      : undefined;

    if (!center || center.kind !== "activity") {
      unallocated.push(entry);
      continue;
    }

    const key = `activity:${center.id}`;
    const group = groups.get(key) ?? { label: center.name, entries: [] };
    group.entries.push(entry);
    groups.set(key, group);
  }

  return addUnallocated(buildRows(groups), unallocated);
}
