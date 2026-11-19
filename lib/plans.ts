export type PlanLimits = {
  farms?: number;
  users?: number;
  animals?: number;
  modules?: string[];
};

export function parsePlanLimits(value: unknown): PlanLimits {
  if (!value || typeof value !== "object") return {};
  const record = value as Record<string, unknown>;

  return {
    farms:
      typeof record.farms === "number" && record.farms >= 0
        ? record.farms
        : undefined,
    users:
      typeof record.users === "number" && record.users >= 0
        ? record.users
        : undefined,
    animals:
      typeof record.animals === "number" && record.animals >= 0
        ? record.animals
        : undefined,
    modules: Array.isArray(record.modules)
      ? record.modules.filter((item): item is string => typeof item === "string")
      : undefined,
  };
}

export function usagePercent(used: number, limit?: number): number | null {
  if (!limit || limit <= 0) return null;
  const percent = Math.round((used / limit) * 100);
  return Math.max(0, Math.min(100, percent));
}

export const PLAN_STATUS_LABELS: Record<string, string> = {
  trial: "Em avaliação",
  active: "Ativa",
  past_due: "Em atraso",
  canceled: "Cancelada",
  suspended: "Suspensa",
};

export function planStatusLabel(status: string): string {
  return PLAN_STATUS_LABELS[status] ?? status;
}

export const PLAN_MODULE_LABELS: Record<string, string> = {
  core: "Núcleo",
  livestock: "Pecuária",
  crops: "Lavoura",
  inventory: "Estoque",
  finance: "Financeiro",
};

export function planModulesLabel(modules?: string[]): string {
  if (!modules || modules.length === 0) return "—";
  return modules
    .map((module) => PLAN_MODULE_LABELS[module] ?? module)
    .join(" · ");
}
