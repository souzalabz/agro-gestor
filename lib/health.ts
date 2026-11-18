import type { HealthKind } from "@/lib/offline/db";

export const HEALTH_KIND_LABELS: Record<HealthKind, string> = {
  vaccination: "Vacinação",
  deworming: "Vermifugação",
  treatment: "Tratamento",
  other: "Outro",
};

export const HEALTH_KIND_OPTIONS: HealthKind[] = [
  "vaccination",
  "deworming",
  "treatment",
  "other",
];

export function healthReleaseDate(
  appliedAt: string,
  withdrawalDays: number,
): Date | null {
  if (!Number.isFinite(withdrawalDays) || withdrawalDays <= 0) return null;
  const applied = new Date(appliedAt);
  if (Number.isNaN(applied.getTime())) return null;
  applied.setDate(applied.getDate() + withdrawalDays);
  return applied;
}

export function healthWithdrawalStatus(
  appliedAt: string,
  withdrawalDays: number,
  now = Date.now(),
): { under: boolean; releaseAt: Date | null } {
  const releaseAt = healthReleaseDate(appliedAt, withdrawalDays);
  if (!releaseAt) return { under: false, releaseAt: null };
  return { under: releaseAt.getTime() > now, releaseAt };
}
