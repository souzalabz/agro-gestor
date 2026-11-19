import type {
  AnimalCategory,
  LocalAnimal,
  LocalCarcassYield,
  LocalCostCenter,
  LocalFarm,
  LocalField,
  LocalFinanceEntry,
  LocalLot,
  LocalWeighing,
} from "@/lib/offline/db";

function isCost(entry: LocalFinanceEntry): boolean {
  return entry.kind === "payable" && entry.status !== "canceled";
}

function sumCents(entries: LocalFinanceEntry[]): number {
  return entries.reduce((total, entry) => total + entry.amount_cents, 0);
}

export type FieldCost = {
  fieldId: string;
  fieldName: string;
  farmId: string;
  farmName: string;
  areaHa: number;
  costCents: number;
  costPerHaCents: number | null;
  complete: boolean;
  entries: LocalFinanceEntry[];
};

export function fieldCosts(input: {
  farms: LocalFarm[];
  fields: LocalField[];
  centers: LocalCostCenter[];
  entries: LocalFinanceEntry[];
}): FieldCost[] {
  const farmNames = new Map(input.farms.map((farm) => [farm.id, farm.name]));
  const fieldByCenter = new Map(
    input.centers
      .filter((center) => Boolean(center.field_id))
      .map((center) => [center.id, center.field_id as string]),
  );
  const byField = new Map<string, LocalFinanceEntry[]>();

  for (const entry of input.entries) {
    if (!isCost(entry) || !entry.cost_center_id) continue;
    const fieldId = fieldByCenter.get(entry.cost_center_id);
    if (!fieldId) continue;
    const list = byField.get(fieldId) ?? [];
    list.push(entry);
    byField.set(fieldId, list);
  }

  return input.fields
    .map((field) => {
      const entries = (byField.get(field.id) ?? []).sort((a, b) =>
        a.due_date.localeCompare(b.due_date),
      );
      const areaHa = Number(field.area_ha ?? 0);
      const costCents = sumCents(entries);
      const complete = areaHa > 0 && entries.length > 0;

      return {
        fieldId: field.id,
        fieldName: field.name,
        farmId: field.farm_id,
        farmName: farmNames.get(field.farm_id) ?? "Fazenda",
        areaHa,
        costCents,
        costPerHaCents: complete ? Math.round(costCents / areaHa) : null,
        complete,
        entries,
      };
    })
    .sort(
      (a, b) =>
        a.farmName.localeCompare(b.farmName, "pt-BR") ||
        a.fieldName.localeCompare(b.fieldName, "pt-BR"),
    );
}

export type FarmCost = {
  farmId: string;
  farmName: string;
  areaHa: number;
  fieldCostCents: number;
  overheadCents: number;
  lotCostCents: number;
  totalCents: number;
  costPerHaCents: number | null;
  complete: boolean;
  fieldCount: number;
};

export function farmCosts(input: {
  farms: LocalFarm[];
  fields: LocalField[];
  lots: LocalLot[];
  centers: LocalCostCenter[];
  entries: LocalFinanceEntry[];
}): FarmCost[] {
  const fieldBreakdown = fieldCosts(input);
  const centerById = new Map(input.centers.map((center) => [center.id, center]));
  const lotFarm = new Map(input.lots.map((lot) => [lot.id, lot.farm_id]));
  const overheadByFarm = new Map<string, number>();
  const lotByFarm = new Map<string, number>();

  for (const entry of input.entries) {
    if (!isCost(entry)) continue;
    const center = entry.cost_center_id
      ? centerById.get(entry.cost_center_id)
      : undefined;

    if (center?.field_id) continue;

    if (center?.lot_id) {
      const farmId = center.farm_id ?? lotFarm.get(center.lot_id) ?? null;
      if (farmId) {
        lotByFarm.set(farmId, (lotByFarm.get(farmId) ?? 0) + entry.amount_cents);
      }
      continue;
    }

    const farmId = entry.farm_id ?? center?.farm_id ?? null;
    if (!farmId) continue;
    overheadByFarm.set(
      farmId,
      (overheadByFarm.get(farmId) ?? 0) + entry.amount_cents,
    );
  }

  return input.farms
    .map((farm) => {
      const fields = fieldBreakdown.filter(
        (field) => field.farmId === farm.id,
      );
      const areaHa = fields.reduce((total, field) => total + field.areaHa, 0);
      const fieldCostCents = fields.reduce(
        (total, field) => total + field.costCents,
        0,
      );
      const overheadCents = overheadByFarm.get(farm.id) ?? 0;
      const lotCostCents = lotByFarm.get(farm.id) ?? 0;
      const totalCents = fieldCostCents + overheadCents;
      const complete = areaHa > 0 && totalCents > 0;

      return {
        farmId: farm.id,
        farmName: farm.name,
        areaHa,
        fieldCostCents,
        overheadCents,
        lotCostCents,
        totalCents,
        costPerHaCents: complete ? Math.round(totalCents / areaHa) : null,
        complete,
        fieldCount: fields.length,
      };
    })
    .sort((a, b) => a.farmName.localeCompare(b.farmName, "pt-BR"));
}

export function unallocatedCostCents(
  entries: LocalFinanceEntry[],
  centers: LocalCostCenter[],
): number {
  const centerById = new Map(centers.map((center) => [center.id, center]));

  return entries.reduce((total, entry) => {
    if (!isCost(entry) || entry.farm_id) return total;
    const center = entry.cost_center_id
      ? centerById.get(entry.cost_center_id)
      : undefined;
    if (!center) return total + entry.amount_cents;
    if (!center.farm_id && !center.field_id && !center.lot_id) {
      return total + entry.amount_cents;
    }
    return total;
  }, 0);
}

export type LotCost = {
  lotId: string;
  lotName: string;
  farmId: string;
  farmName: string;
  headCount: number;
  weighedCount: number;
  missingWeighings: number;
  missingYields: number;
  liveWeightKg: number;
  arrobas: number;
  costCents: number;
  costPerArrobaCents: number | null;
  complete: boolean;
  latestWeighingAt: string | null;
  entries: LocalFinanceEntry[];
};

export function lotCosts(input: {
  farms: LocalFarm[];
  lots: LocalLot[];
  animals: LocalAnimal[];
  weighings: LocalWeighing[];
  centers: LocalCostCenter[];
  entries: LocalFinanceEntry[];
  yields: LocalCarcassYield[];
}): LotCost[] {
  const farmNames = new Map(input.farms.map((farm) => [farm.id, farm.name]));
  const yieldByCategory = new Map<AnimalCategory, number>(
    input.yields.map((row) => [row.category, row.yield_percent]),
  );
  const latestWeighing = new Map<string, LocalWeighing>();

  for (const weighing of input.weighings) {
    const current = latestWeighing.get(weighing.animal_id);
    if (!current || weighing.measured_at > current.measured_at) {
      latestWeighing.set(weighing.animal_id, weighing);
    }
  }

  const centerByLot = new Map(
    input.centers
      .filter((center) => Boolean(center.lot_id))
      .map((center) => [center.id, center.lot_id as string]),
  );
  const entriesByLot = new Map<string, LocalFinanceEntry[]>();

  for (const entry of input.entries) {
    if (!isCost(entry) || !entry.cost_center_id) continue;
    const lotId = centerByLot.get(entry.cost_center_id);
    if (!lotId) continue;
    const list = entriesByLot.get(lotId) ?? [];
    list.push(entry);
    entriesByLot.set(lotId, list);
  }

  return input.lots
    .map((lot) => {
      const animals = input.animals.filter(
        (animal) => animal.lot_id === lot.id && animal.status !== "dead",
      );
      let liveWeightKg = 0;
      let arrobas = 0;
      let weighedCount = 0;
      let missingWeighings = 0;
      let missingYields = 0;
      let latestWeighingAt: string | null = null;

      for (const animal of animals) {
        const weighing = latestWeighing.get(animal.id);
        if (!weighing) {
          missingWeighings += 1;
          continue;
        }

        const weightKg = Number(weighing.weight_kg);
        if (!Number.isFinite(weightKg) || weightKg <= 0) {
          missingWeighings += 1;
          continue;
        }

        weighedCount += 1;
        liveWeightKg += weightKg;
        if (!latestWeighingAt || weighing.measured_at > latestWeighingAt) {
          latestWeighingAt = weighing.measured_at;
        }

        const yieldPercent = yieldByCategory.get(animal.category);
        if (!yieldPercent) {
          missingYields += 1;
          continue;
        }
        arrobas += (weightKg * (yieldPercent / 100)) / 15;
      }

      const entries = (entriesByLot.get(lot.id) ?? []).sort((a, b) =>
        a.due_date.localeCompare(b.due_date),
      );
      const costCents = sumCents(entries);
      const complete =
        animals.length > 0 &&
        missingWeighings === 0 &&
        missingYields === 0 &&
        costCents > 0 &&
        arrobas > 0;

      return {
        lotId: lot.id,
        lotName: lot.name,
        farmId: lot.farm_id,
        farmName: farmNames.get(lot.farm_id) ?? "Fazenda",
        headCount: animals.length,
        weighedCount,
        missingWeighings,
        missingYields,
        liveWeightKg: Math.round(liveWeightKg * 10) / 10,
        arrobas: Math.round(arrobas * 100) / 100,
        costCents,
        costPerArrobaCents: complete
          ? Math.round(costCents / arrobas)
          : null,
        complete,
        latestWeighingAt,
        entries,
      };
    })
    .sort(
      (a, b) =>
        a.farmName.localeCompare(b.farmName, "pt-BR") ||
        a.lotName.localeCompare(b.lotName, "pt-BR"),
    );
}
