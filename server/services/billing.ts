import "server-only";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { asUser, type Db } from "@/db/pg";
import {
  animal,
  billingInvoice,
  farm,
  membership,
  organization,
  plan,
  type Role,
} from "@/db/schema";
import { ServiceError } from "@/lib/form";
import { parsePlanLimits, type PlanLimits } from "@/lib/plans";
import { canManageOrg } from "@/lib/rbac";

export type BillingResult =
  | { ok: true; message?: string }
  | { ok: false; error: string };

export type BillingPlan = {
  code: string;
  name: string;
  tagline: string | null;
  description: string | null;
  priceCents: number;
  annualPriceCents: number;
  currency: string;
  billingInterval: string;
  recommended: boolean;
  sortOrder: number;
  features: string[];
  limits: PlanLimits;
};

export type BillingInvoiceView = {
  id: string;
  planCode: string;
  planName: string;
  amountCents: number;
  currency: string;
  billingCycle: string;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
  status: string;
  paidAt: string | null;
  method: string;
  notes: string | null;
};

export type BillingOverview = {
  organization: {
    name: string;
    planCode: string;
    status: string;
    billingCycle: string;
    trialEndsAt: string | null;
    billingEmail: string | null;
  };
  plans: BillingPlan[];
  usage: {
    farms: number;
    users: number;
    animals: number;
  };
  invoices: BillingInvoiceView[];
};

function dateOnly(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
    2,
    "0",
  )}-${String(date.getDate()).padStart(2, "0")}`;
}

function currentPeriod(cycle: "month" | "year" = "month"): {
  start: string;
  end: string;
  due: string;
} {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end =
    cycle === "year"
      ? new Date(now.getFullYear() + 1, now.getMonth(), 0)
      : new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const due = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 10);
  return { start: dateOnly(start), end: dateOnly(end), due: dateOnly(due) };
}

async function actorRole(
  db: Db,
  userId: string,
  orgId: string,
): Promise<Role | null> {
  const rows = await db
    .select({ role: membership.role })
    .from(membership)
    .where(
      and(
        eq(membership.userId, userId),
        eq(membership.orgId, orgId),
        eq(membership.status, "active"),
        isNull(membership.deletedAt),
      ),
    )
    .limit(1);
  return rows[0]?.role ?? null;
}

export async function getBillingOverview(
  userId: string,
  orgId: string,
): Promise<BillingOverview> {
  return asUser(userId, async (db) => {
    const [org] = await db
      .select()
      .from(organization)
      .where(
        and(eq(organization.id, orgId), isNull(organization.deletedAt)),
      )
      .limit(1);

    if (!org) throw new ServiceError("Organização não encontrada.");

    const [plans, farms, users, animals, invoices] = await Promise.all([
      db
        .select()
        .from(plan)
        .where(eq(plan.isActive, true))
        .orderBy(asc(plan.sortOrder), asc(plan.priceCents)),
      db
        .select({ value: sql<number>`count(*)::int` })
        .from(farm)
        .where(and(eq(farm.orgId, orgId), isNull(farm.deletedAt))),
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
        .from(animal)
        .where(and(eq(animal.orgId, orgId), isNull(animal.deletedAt))),
      db
        .select()
        .from(billingInvoice)
        .where(eq(billingInvoice.orgId, orgId))
        .orderBy(desc(billingInvoice.createdAt))
        .limit(24),
    ]);

    const planNames = new Map(plans.map((item) => [item.code, item.name]));

    return {
      organization: {
        name: org.name,
        planCode: org.planCode,
        status: org.status,
        billingCycle: org.billingCycle,
        trialEndsAt: org.trialEndsAt?.toISOString() ?? null,
        billingEmail: org.billingEmail,
      },
      plans: plans.map((item) => ({
        code: item.code,
        name: item.name,
        tagline: item.tagline,
        description: item.description,
        priceCents: item.priceCents,
        annualPriceCents: item.annualPriceCents,
        currency: item.currency,
        billingInterval: item.billingInterval,
        recommended: item.recommended,
        sortOrder: item.sortOrder,
        features: Array.isArray(item.features) ? item.features : [],
        limits: parsePlanLimits(item.limits),
      })),
      usage: {
        farms: Number(farms[0]?.value ?? 0),
        users: Number(users[0]?.value ?? 0),
        animals: Number(animals[0]?.value ?? 0),
      },
      invoices: invoices.map((invoice) => ({
        id: invoice.id,
        planCode: invoice.planCode,
        planName: planNames.get(invoice.planCode) ?? invoice.planCode,
        amountCents: invoice.amountCents,
        currency: invoice.currency,
        billingCycle: invoice.billingCycle,
        periodStart: invoice.periodStart,
        periodEnd: invoice.periodEnd,
        dueDate: invoice.dueDate,
        status: invoice.status,
        paidAt: invoice.paidAt?.toISOString() ?? null,
        method: invoice.method,
        notes: invoice.notes,
      })),
    };
  });
}

async function ensureCurrentInvoice(
  db: Db,
  userId: string,
  orgId: string,
  planCode: string,
  amountCents: number,
  currency: string,
  cycle: "month" | "year",
): Promise<boolean> {
  if (amountCents <= 0) return false;
  const period = currentPeriod(cycle);

  const existing = await db
    .select({ id: billingInvoice.id })
    .from(billingInvoice)
    .where(
      and(
        eq(billingInvoice.orgId, orgId),
        eq(billingInvoice.planCode, planCode),
        eq(billingInvoice.periodStart, period.start),
      ),
    )
    .limit(1);

  if (existing.length > 0) return false;

  await db.insert(billingInvoice).values({
    id: crypto.randomUUID(),
    orgId,
    planCode,
    amountCents,
    currency,
    billingCycle: cycle,
    periodStart: period.start,
    periodEnd: period.end,
    dueDate: period.due,
    method: "manual",
    createdBy: userId,
  });

  return true;
}

export async function changePlan(
  userId: string,
  orgId: string,
  planCode: string,
  cycle: "month" | "year" = "month",
): Promise<BillingResult> {
  try {
    return await asUser(userId, async (db) => {
      const role = await actorRole(db, userId, orgId);
      if (!role || !canManageOrg(role)) {
        return {
          ok: false as const,
          error: "Apenas proprietário ou administrador pode mudar o plano.",
        };
      }

      const [target] = await db
        .select()
        .from(plan)
        .where(and(eq(plan.code, planCode), eq(plan.isActive, true)))
        .limit(1);

      if (!target) {
        return { ok: false as const, error: "Plano indisponível." };
      }

      const billingCycle = target.code === "trial" ? "month" : cycle;
      const trialEndsAt =
        target.code === "trial"
          ? new Date(Date.now() + 14 * 86_400_000)
          : null;

      await db
        .update(organization)
        .set({
          planCode: target.code,
          status: target.code === "trial" ? "trial" : "active",
          billingCycle,
          trialEndsAt,
        })
        .where(eq(organization.id, orgId));

      const amountCents =
        billingCycle === "year"
          ? target.annualPriceCents
          : target.priceCents;

      const created = await ensureCurrentInvoice(
        db,
        userId,
        orgId,
        target.code,
        amountCents,
        target.currency,
        billingCycle,
      );

      return {
        ok: true as const,
        message: created
          ? `Plano alterado para ${target.name}. Fatura do período gerada.`
          : `Plano alterado para ${target.name}.`,
      };
    });
  } catch (error) {
    console.error(error);
    return { ok: false, error: "Não foi possível alterar o plano." };
  }
}

export async function createInvoice(
  userId: string,
  orgId: string,
): Promise<BillingResult> {
  try {
    return await asUser(userId, async (db) => {
      const role = await actorRole(db, userId, orgId);
      if (!role || !canManageOrg(role)) {
        return {
          ok: false as const,
          error: "Apenas proprietário ou administrador pode gerar fatura.",
        };
      }

      const [org] = await db
        .select({
          planCode: organization.planCode,
          billingCycle: organization.billingCycle,
        })
        .from(organization)
        .where(eq(organization.id, orgId))
        .limit(1);
      if (!org) return { ok: false as const, error: "Organização não encontrada." };

      const cycle: "month" | "year" =
        org.billingCycle === "year" ? "year" : "month";

      const [current] = await db
        .select()
        .from(plan)
        .where(eq(plan.code, org.planCode))
        .limit(1);
      if (!current) {
        return { ok: false as const, error: "Plano atual não encontrado." };
      }

      const amountCents =
        cycle === "year" ? current.annualPriceCents : current.priceCents;
      if (amountCents <= 0) {
        return {
          ok: false as const,
          error: "O plano atual não tem cobrança neste ciclo.",
        };
      }

      const period = currentPeriod(cycle);
      const existing = await db
        .select({ id: billingInvoice.id })
        .from(billingInvoice)
        .where(
          and(
            eq(billingInvoice.orgId, orgId),
            eq(billingInvoice.planCode, current.code),
            eq(billingInvoice.periodStart, period.start),
          ),
        )
        .limit(1);

      if (existing.length > 0) {
        return {
          ok: false as const,
          error: "Já existe fatura deste plano para o período.",
        };
      }

      await db.insert(billingInvoice).values({
        id: crypto.randomUUID(),
        orgId,
        planCode: current.code,
        amountCents,
        currency: current.currency,
        billingCycle: cycle,
        periodStart: period.start,
        periodEnd: period.end,
        dueDate: period.due,
        method: "manual",
        createdBy: userId,
      });

      return { ok: true as const, message: "Fatura do mês gerada." };
    });
  } catch (error) {
    console.error(error);
    return { ok: false, error: "Não foi possível gerar a fatura." };
  }
}

export async function markInvoicePaid(
  userId: string,
  orgId: string,
  invoiceId: string,
): Promise<BillingResult> {
  try {
    return await asUser(userId, async (db) => {
      const role = await actorRole(db, userId, orgId);
      if (!role || !canManageOrg(role)) {
        return {
          ok: false as const,
          error: "Apenas proprietário ou administrador pode baixar fatura.",
        };
      }

      const updated = await db
        .update(billingInvoice)
        .set({
          status: "paid",
          paidAt: new Date(),
          method: "manual",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(billingInvoice.id, invoiceId),
            eq(billingInvoice.orgId, orgId),
            eq(billingInvoice.status, "open"),
          ),
        )
        .returning({ id: billingInvoice.id });

      if (updated.length === 0) {
        return {
          ok: false as const,
          error: "Fatura não encontrada ou já baixada.",
        };
      }

      await db
        .update(organization)
        .set({ status: "active" })
        .where(eq(organization.id, orgId));

      return { ok: true as const, message: "Fatura marcada como paga." };
    });
  } catch (error) {
    console.error(error);
    return { ok: false, error: "Não foi possível baixar a fatura." };
  }
}
