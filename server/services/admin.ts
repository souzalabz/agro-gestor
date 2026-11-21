import "server-only";
import { desc, eq, isNull, sql } from "drizzle-orm";
import { getDb } from "@/db/pg";
import {
  appUser,
  billingInvoice,
  organization,
  plan,
} from "@/db/schema";

export type PlatformOrg = {
  id: string;
  name: string;
  slug: string;
  planCode: string;
  planName: string;
  status: string;
  billingCycle: string;
  priceCents: number;
  annualPriceCents: number;
  createdAt: string;
  trialEndsAt: string | null;
  farms: number;
  users: number;
  animals: number;
  mrrCents: number;
};

export type PlatformOverview = {
  organizations: PlatformOrg[];
  totals: {
    organizations: number;
    trial: number;
    active: number;
    farms: number;
    users: number;
    animals: number;
    mrrCents: number;
  };
  openInvoices: {
    count: number;
    amountCents: number;
  };
};

export async function isPlatformAdmin(userId: string): Promise<boolean> {
  const rows = await getDb()
    .select({ isPlatformAdmin: appUser.isPlatformAdmin })
    .from(appUser)
    .where(eq(appUser.id, userId))
    .limit(1);

  return rows[0]?.isPlatformAdmin === true;
}

export async function getPlatformOverview(): Promise<PlatformOverview> {
  const db = getDb();

  const rows = await db
    .select({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      planCode: organization.planCode,
      planName: plan.name,
      status: organization.status,
      billingCycle: organization.billingCycle,
      priceCents: plan.priceCents,
      annualPriceCents: plan.annualPriceCents,
      createdAt: organization.createdAt,
      trialEndsAt: organization.trialEndsAt,
      farms: sql<number>`(
        select count(*)::int from farm f
        where f.org_id = ${organization.id} and f.deleted_at is null
      )`,
      users: sql<number>`(
        select count(*)::int from membership m
        where m.org_id = ${organization.id}
          and m.status = 'active' and m.deleted_at is null
      )`,
      animals: sql<number>`(
        select count(*)::int from animal a
        where a.org_id = ${organization.id} and a.deleted_at is null
      )`,
    })
    .from(organization)
    .leftJoin(plan, eq(plan.code, organization.planCode))
    .where(isNull(organization.deletedAt))
    .orderBy(desc(organization.createdAt));

  const organizations: PlatformOrg[] = rows.map((row) => {
    const priceCents = Number(row.priceCents ?? 0);
    const annualPriceCents = Number(row.annualPriceCents ?? 0);
    const mrrCents =
      row.status === "active"
        ? row.billingCycle === "year"
          ? Math.round(annualPriceCents / 12)
          : priceCents
        : 0;

    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      planCode: row.planCode,
      planName: row.planName ?? row.planCode,
      status: row.status,
      billingCycle: row.billingCycle,
      priceCents,
      annualPriceCents,
      createdAt: row.createdAt.toISOString(),
      trialEndsAt: row.trialEndsAt?.toISOString() ?? null,
      farms: Number(row.farms ?? 0),
      users: Number(row.users ?? 0),
      animals: Number(row.animals ?? 0),
      mrrCents,
    };
  });

  const openInvoices = await db
    .select({
      count: sql<number>`count(*)::int`,
      amountCents: sql<number>`coalesce(sum(amount_cents), 0)::bigint`,
    })
    .from(billingInvoice)
    .where(eq(billingInvoice.status, "open"));

  return {
    organizations,
    totals: {
      organizations: organizations.length,
      trial: organizations.filter((item) => item.status === "trial").length,
      active: organizations.filter((item) => item.status === "active").length,
      farms: organizations.reduce((total, item) => total + item.farms, 0),
      users: organizations.reduce((total, item) => total + item.users, 0),
      animals: organizations.reduce((total, item) => total + item.animals, 0),
      mrrCents: organizations.reduce(
        (total, item) => total + item.mrrCents,
        0,
      ),
    },
    openInvoices: {
      count: Number(openInvoices[0]?.count ?? 0),
      amountCents: Number(openInvoices[0]?.amountCents ?? 0),
    },
  };
}
