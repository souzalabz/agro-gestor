import type { AnimalCategory, AnimalSex } from "@/lib/offline/db";

export const SEX_LABELS: Record<AnimalSex, string> = {
  male: "Macho",
  female: "Fêmea",
};

export const CATEGORY_LABELS: Record<AnimalCategory, string> = {
  calf: "Bezerro(a)",
  heifer: "Novilha",
  steer: "Garrote",
  bull: "Touro",
  cow: "Vaca",
  ox: "Boi",
};

export const CATEGORY_OPTIONS: AnimalCategory[] = [
  "calf",
  "heifer",
  "steer",
  "bull",
  "cow",
  "ox",
];

export function gmdBetween(
  latestWeightKg: string | number | null | undefined,
  latestAt: string | null | undefined,
  previousWeightKg: string | number | null | undefined,
  previousAt: string | null | undefined,
): number | null {
  if (!latestAt || !previousAt) return null;

  const days =
    (new Date(latestAt).getTime() - new Date(previousAt).getTime()) / 86_400_000;
  const latest = Number(latestWeightKg);
  const previous = Number(previousWeightKg);

  if (
    !Number.isFinite(days) ||
    days < 1 ||
    !Number.isFinite(latest) ||
    !Number.isFinite(previous)
  ) {
    return null;
  }

  return (latest - previous) / days;
}
