export type RecommendationUsage = {
  farms: number;
  users: number;
  animals: number;
};

export type RecommendationPlan = {
  code: string;
  name: string;
  priceCents: number;
  annualPriceCents: number;
  sortOrder: number;
  limits: {
    farms?: number;
    users?: number;
    animals?: number;
  };
};

export type PlanRecommendation = {
  plan: RecommendationPlan;
  fits: boolean;
  reason: string;
};

export function planFits(
  plan: RecommendationPlan,
  usage: RecommendationUsage,
): boolean {
  const checks: Array<[number, number | undefined]> = [
    [usage.farms, plan.limits.farms],
    [usage.users, plan.limits.users],
    [usage.animals, plan.limits.animals],
  ];

  return checks.every(([used, limit]) => limit === undefined || used <= limit);
}

export function recommendPlan(
  plans: RecommendationPlan[],
  usage: RecommendationUsage,
): PlanRecommendation | null {
  const paid = plans
    .filter((plan) => plan.priceCents > 0)
    .sort(
      (a, b) =>
        a.sortOrder - b.sortOrder || a.priceCents - b.priceCents,
    );

  if (paid.length === 0) return null;

  const fitting = paid.find((plan) => planFits(plan, usage));
  const usageText = `${usage.farms} fazenda(s), ${usage.users} usuário(s) e ${usage.animals} animal(is)`;

  if (fitting) {
    return {
      plan: fitting,
      fits: true,
      reason: `Cobre o uso atual de ${usageText}.`,
    };
  }

  const largest = paid[paid.length - 1];
  return {
    plan: largest,
    fits: false,
    reason: `O uso atual de ${usageText} passa dos limites do ${largest.name}. Fale com vendas para um plano sob medida.`,
  };
}

export function annualSavingsCents(plan: RecommendationPlan): number {
  return Math.max(0, plan.priceCents * 12 - plan.annualPriceCents);
}

export function cyclePriceCents(
  plan: RecommendationPlan,
  cycle: "month" | "year",
): number {
  return cycle === "year" ? plan.annualPriceCents : plan.priceCents;
}
