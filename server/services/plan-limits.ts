import "server-only";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db/pg";
import { animal, farm, invitation, membership, organization, plan } from "@/db/schema";
import { ServiceError } from "@/lib/form";
import { parsePlanLimits, type PlanLimits } from "@/lib/plans";

export async function getPlanLimits(
  db: Db,
  orgId: string,
): Promise<PlanLimits> {
  const rows = await db
    .select({ limits: plan.limits })
    .from(organization)
    .innerJoin(plan, eq(plan.code, organization.planCode))
    .where(eq(organization.id, orgId))
    .limit(1);

  return parsePlanLimits(rows[0]?.limits);
}

export async function assertFarmLimit(db: Db, orgId: string): Promise<void> {
  const limits = await getPlanLimits(db, orgId);
  if (limits.farms === undefined) return;

  const rows = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(farm)
    .where(and(eq(farm.orgId, orgId), isNull(farm.deletedAt)));
  const used = Number(rows[0]?.value ?? 0);

  if (used >= limits.farms) {
    throw new ServiceError(
      `Seu plano permite ${limits.farms} fazenda(s). Faça upgrade em Plano e cobrança para cadastrar outra.`,
    );
  }
}

export async function assertUserLimit(db: Db, orgId: string): Promise<void> {
  const limits = await getPlanLimits(db, orgId);
  if (limits.users === undefined) return;

  const [members, invites] = await Promise.all([
    db
      .select({ value: sql<number>`count(*)::int` })
      .from(membership)
      .where(
        and(
          eq(membership.orgId, orgId),
          eq(membership.status, "active"),
          isNull(membership.deletedAt),
        ),
      ),
    db
      .select({ value: sql<number>`count(*)::int` })
      .from(invitation)
      .where(
        and(
          eq(invitation.orgId, orgId),
          eq(invitation.status, "pending"),
          gt(invitation.expiresAt, new Date()),
        ),
      ),
  ]);

  const used =
    Number(members[0]?.value ?? 0) + Number(invites[0]?.value ?? 0);

  if (used >= limits.users) {
    throw new ServiceError(
      `Seu plano permite ${limits.users} usuário(s). Faça upgrade em Plano e cobrança para convidar mais gente.`,
    );
  }
}

export async function animalLimitReached(
  db: Db,
  orgId: string,
): Promise<boolean> {
  const limits = await getPlanLimits(db, orgId);
  if (limits.animals === undefined) return false;

  const rows = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(animal)
    .where(and(eq(animal.orgId, orgId), isNull(animal.deletedAt)));

  return Number(rows[0]?.value ?? 0) >= limits.animals;
}
