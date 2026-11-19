import type {
  LocalCostCenter,
  LocalFarm,
  LocalField,
  LocalFinanceEntry,
  LocalLot,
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
