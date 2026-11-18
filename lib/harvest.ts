import type { HarvestUnit } from "@/lib/offline/db";

export const HARVEST_UNIT_LABELS: Record<HarvestUnit, string> = {
  sc: "Saca (60 kg)",
  kg: "Quilograma",
  t: "Tonelada",
};

export const HARVEST_UNIT_OPTIONS: HarvestUnit[] = ["sc", "kg", "t"];

export function toSacas(quantity: number, unit: HarvestUnit): number {
  if (!Number.isFinite(quantity)) return 0;
  if (unit === "sc") return quantity;
  if (unit === "kg") return quantity / 60;
  return (quantity * 1000) / 60;
}

export function productivityScHa(
  quantity: number,
  unit: HarvestUnit,
  areaHa: number,
): number | null {
  if (!Number.isFinite(areaHa) || areaHa <= 0) return null;
  const sacas = toSacas(quantity, unit);
  if (!Number.isFinite(sacas)) return null;
  return sacas / areaHa;
}
