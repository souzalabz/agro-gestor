import "server-only";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db/pg";
import { plan } from "@/db/schema";
import { parsePlanLimits, type PlanLimits } from "@/lib/plans";

export type PublicPlan = {
  code: string;
  name: string;
  tagline: string | null;
  description: string | null;
  priceCents: number;
  annualPriceCents: number;
  currency: string;
  features: string[];
  recommended: boolean;
  sortOrder: number;
  limits: PlanLimits;
};

export async function listPublicPlans(): Promise<PublicPlan[]> {
  const rows = await getDb()
    .select()
    .from(plan)
    .where(eq(plan.isActive, true))
    .orderBy(asc(plan.sortOrder), asc(plan.priceCents));

  return rows.map((row) => ({
    code: row.code,
    name: row.name,
    tagline: row.tagline,
    description: row.description,
    priceCents: row.priceCents,
    annualPriceCents: row.annualPriceCents,
    currency: row.currency,
    features: Array.isArray(row.features) ? row.features : [],
    recommended: row.recommended,
    sortOrder: row.sortOrder,
    limits: parsePlanLimits(row.limits),
  }));
}
