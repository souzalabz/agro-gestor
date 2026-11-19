import { healthWithdrawalStatus } from "@/lib/health";
import { productivityScHa, toSacas } from "@/lib/harvest";
import type {
  LocalAnimal,
  LocalHarvest,
  LocalHealthEvent,
  LocalItem,
  LocalLot,
  LocalStockMovement,
  LocalWeighing,
} from "@/lib/offline/db";

export type StockAlert = {
  itemId: string;
  itemName: string;
  unit: string;
  balance: number;
  minStock: number;
};

export function itemBalances(
  movements: LocalStockMovement[],
): Map<string, number> {
  const balances = new Map<string, number>();

  for (const movement of movements) {
    const quantity = Number(movement.quantity);
    if (!Number.isFinite(quantity)) continue;
    const signed =
      movement.kind === "out" || movement.kind === "transfer_out"
        ? -quantity
        : quantity;
    balances.set(movement.item_id, (balances.get(movement.item_id) ?? 0) + signed);
  }

  return balances;
}

export function stockAlerts(
  items: LocalItem[],
  movements: LocalStockMovement[],
): StockAlert[] {
  const balances = itemBalances(movements);

  return items
    .flatMap((item) => {
      const minStock = Number(item.min_stock ?? 0);
      if (!Number.isFinite(minStock) || minStock <= 0) return [];
      const balance = balances.get(item.id) ?? 0;
      if (balance >= minStock) return [];
      return [
        {
          itemId: item.id,
          itemName: item.name,
          unit: item.unit,
          balance,
          minStock,
        },
      ];
    })
    .sort((a, b) => a.itemName.localeCompare(b.itemName, "pt-BR"));
}

export type WithdrawalAlert = {
  eventId: string;
  product: string;
  animalId: string | null;
  animalTag: string | null;
  lotName: string | null;
  releaseAt: Date;
  daysLeft: number;
};

export function activeWithdrawals(
  events: LocalHealthEvent[],
  animals: LocalAnimal[],
  lots: LocalLot[],
  now = Date.now(),
): WithdrawalAlert[] {
  const animalById = new Map(animals.map((animal) => [animal.id, animal]));
  const lotNames = new Map(lots.map((lot) => [lot.id, lot.name]));
  const alerts: WithdrawalAlert[] = [];

  for (const event of events) {
    const status = healthWithdrawalStatus(
      event.applied_at,
      event.withdrawal_days,
      now,
    );
    if (!status.under || !status.releaseAt) continue;

    const animal = event.animal_id
      ? animalById.get(event.animal_id)
      : undefined;
    const lotName = animal?.lot_id
      ? lotNames.get(animal.lot_id) ?? null
      : null;

    alerts.push({
      eventId: event.id,
      product: event.product,
      animalId: animal?.id ?? null,
      animalTag: animal?.tag ?? null,
      lotName,
      releaseAt: status.releaseAt,
      daysLeft: Math.max(
        0,
        Math.ceil((status.releaseAt.getTime() - now) / 86_400_000),
      ),
    });
  }

  return alerts.sort(
    (a, b) => a.releaseAt.getTime() - b.releaseAt.getTime(),
  );
}

export type StaleWeighing = {
  animalId: string;
  tag: string;
};

export function staleWeighingAnimals(
  animals: LocalAnimal[],
  weighings: LocalWeighing[],
  days = 90,
  now = Date.now(),
): StaleWeighing[] {
  const latest = new Map<string, string>();

  for (const weighing of weighings) {
    const current = latest.get(weighing.animal_id);
    if (!current || weighing.measured_at > current) {
      latest.set(weighing.animal_id, weighing.measured_at);
    }
  }

  const cutoff = now - days * 86_400_000;

  return animals
    .filter(
      (animal) =>
        animal.status !== "sold" && animal.status !== "dead",
    )
    .filter((animal) => {
      const measuredAt = latest.get(animal.id);
      if (!measuredAt) return true;
      const time = new Date(measuredAt).getTime();
      return Number.isNaN(time) || time < cutoff;
    })
    .map((animal) => ({ animalId: animal.id, tag: animal.tag }))
    .sort((a, b) => a.tag.localeCompare(b.tag, "pt-BR"));
}

export type SeasonSummary = {
  label: string;
  areaHa: number;
  sacas: number;
  productivity: number | null;
  harvestedAt: string;
};

export function seasonSummaries(harvests: LocalHarvest[]): SeasonSummary[] {
  const groups = new Map<
    string,
    { areaHa: number; sacas: number; harvestedAt: string }
  >();

  for (const harvest of harvests) {
    const current = groups.get(harvest.season_label) ?? {
      areaHa: 0,
      sacas: 0,
      harvestedAt: harvest.harvested_at,
    };
    current.areaHa += Number(harvest.area_ha) || 0;
    current.sacas += toSacas(Number(harvest.quantity), harvest.unit);
    if (harvest.harvested_at > current.harvestedAt) {
      current.harvestedAt = harvest.harvested_at;
    }
    groups.set(harvest.season_label, current);
  }

  return Array.from(groups.entries())
    .map(([label, totals]) => ({
      label,
      areaHa: totals.areaHa,
      sacas: totals.sacas,
      productivity:
        totals.areaHa > 0
          ? productivityScHa(totals.sacas, "sc", totals.areaHa)
          : null,
      harvestedAt: totals.harvestedAt,
    }))
    .sort((a, b) => b.harvestedAt.localeCompare(a.harvestedAt));
}
