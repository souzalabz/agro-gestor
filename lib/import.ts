import type { AnimalCategory, AnimalSex } from "@/lib/offline/db";

function splitLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;

  for (const char of line) {
    if (char === '"') {
      quoted = !quoted;
      continue;
    }
    if (char === delimiter && !quoted) {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }

  cells.push(current.trim());
  return cells;
}

export function parseCsv(text: string): string[][] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) return [];

  const first = lines[0];
  const semicolons = (first.match(/;/g) ?? []).length;
  const commas = (first.match(/,/g) ?? []).length;
  const delimiter = semicolons >= commas ? ";" : ",";

  return lines.map((line) => splitLine(line, delimiter));
}

export function parseDecimal(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;

  let normalized = trimmed;
  if (normalized.includes(",") && normalized.includes(".")) {
    normalized = normalized.replace(/\./g, "").replace(",", ".");
  } else if (normalized.includes(",")) {
    normalized = normalized.replace(",", ".");
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function normalizeSex(value: string): AnimalSex | null {
  const normalized = value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (["m", "macho", "male", "machos"].includes(normalized)) return "male";
  if (["f", "femea", "female", "femeas"].includes(normalized)) return "female";
  return null;
}

export function normalizeCategory(value: string): AnimalCategory | null {
  const normalized = value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  const map: Record<string, AnimalCategory> = {
    bezerro: "calf",
    bezerra: "calf",
    calf: "calf",
    novilha: "heifer",
    heifer: "heifer",
    garrote: "steer",
    steer: "steer",
    touro: "bull",
    bull: "bull",
    vaca: "cow",
    cow: "cow",
    boi: "ox",
    ox: "ox",
  };

  return map[normalized] ?? null;
}

export function isHeaderRow(row: string[], known: string[]): boolean {
  const normalized = row.map((cell) =>
    cell
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, ""),
  );

  return normalized.some((cell) => known.includes(cell));
}
