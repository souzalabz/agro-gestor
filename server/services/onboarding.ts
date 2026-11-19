import "server-only";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { Db } from "@/db/pg";
import { asUser } from "@/db/pg";
import {
  animal,
  farm,
  field,
  invitation,
  membership,
  organization,
} from "@/db/schema";
import { canManageOrg } from "@/lib/rbac";

export type OnboardingStep = {
  key: string;
  title: string;
  description: string;
  required: boolean;
  done: boolean;
  href: string;
  cta: string;
};

export type OnboardingState = {
  completedAt: string | null;
  progress: number;
  requiredDone: boolean;
  counts: {
    farms: number;
    farmsWithArea: number;
    fields: number;
    animals: number;
    members: number;
    invites: number;
  };
  farms: Array<{ id: string; name: string; areaHa: number }>;
  steps: OnboardingStep[];
};

async function buildState(db: Db, orgId: string): Promise<OnboardingState> {
  const [org] = await db
    .select({
      onboardingCompletedAt: organization.onboardingCompletedAt,
    })
    .from(organization)
    .where(eq(organization.id, orgId))
    .limit(1);

  const farms = await db
    .select({ id: farm.id, name: farm.name, totalAreaHa: farm.totalAreaHa })
    .from(farm)
    .where(and(eq(farm.orgId, orgId), isNull(farm.deletedAt)))
    .orderBy(farm.name);

  const [fields, animals, members, invites] = await Promise.all([
    db
      .select({ value: sql<number>`count(*)::int` })
      .from(field)
      .where(and(eq(field.orgId, orgId), isNull(field.deletedAt))),
    db
      .select({ value: sql<number>`count(*)::int` })
      .from(animal)
      .where(and(eq(animal.orgId, orgId), isNull(animal.deletedAt))),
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

  const farmRows = farms.map((item) => ({
    id: item.id,
    name: item.name,
    areaHa: Number(item.totalAreaHa ?? 0),
  }));
  const fieldsCount = Number(fields[0]?.value ?? 0);
  const animalsCount = Number(animals[0]?.value ?? 0);
  const membersCount = Number(members[0]?.value ?? 0);
  const invitesCount = Number(invites[0]?.value ?? 0);
  const farmsWithArea = farmRows.filter((item) => item.areaHa > 0).length;

  const farmDone = farmsWithArea > 0;
  const recordDone = fieldsCount > 0 || animalsCount > 0;
  const teamDone = membersCount > 1 || invitesCount > 0;

  const steps: OnboardingStep[] = [
    {
      key: "farm",
      title: "Confirme a área da fazenda",
      description:
        "Informe a área total ou dos talhões para o custo por hectare ficar correto.",
      required: true,
      done: farmDone,
      href: "/fazendas",
      cta: "Revisar fazendas",
    },
    {
      key: "record",
      title: "Registre o primeiro animal ou talhão",
      description:
        "Um rebanho ou uma lavoura já mostra o valor do sistema no campo.",
      required: true,
      done: recordDone,
      href: recordDone ? "/painel" : "/rebanho",
      cta: recordDone ? "Ver painel" : "Cadastrar rebanho",
    },
    {
      key: "team",
      title: "Convide sua equipe",
      description:
        "Capataz, agrônomo ou financeiro entram com o papel certo e acesso por fazenda.",
      required: false,
      done: teamDone,
      href: "/equipe",
      cta: "Convidar equipe",
    },
  ];

  const progress = Math.round(
    (steps.filter((step) => step.done).length / steps.length) * 100,
  );

  return {
    completedAt: org?.onboardingCompletedAt?.toISOString() ?? null,
    progress,
    requiredDone: farmDone && recordDone,
    counts: {
      farms: farms.length,
      farmsWithArea,
      fields: fieldsCount,
      animals: animalsCount,
      members: membersCount,
      invites: invitesCount,
    },
    farms: farmRows,
    steps,
  };
}

export async function getOnboardingState(
  userId: string,
  orgId: string,
): Promise<OnboardingState> {
  return asUser(userId, (db) => buildState(db, orgId));
}

export async function completeOnboarding(
  userId: string,
  orgId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    return await asUser(userId, async (db) => {
      const [actor] = await db
        .select({ role: membership.role })
        .from(membership)
        .where(
          and(
            eq(membership.userId, userId),
            eq(membership.orgId, orgId),
            isNull(membership.deletedAt),
          ),
        )
        .limit(1);

      if (!actor || !canManageOrg(actor.role)) {
        return {
          ok: false as const,
          error: "Apenas proprietário ou administrador pode concluir a configuração.",
        };
      }

      const state = await buildState(db, orgId);
      if (!state.requiredDone) {
        return {
          ok: false as const,
          error:
            "Confirme a área da fazenda e registre ao menos um animal ou talhão antes de concluir.",
        };
      }

      await db
        .update(organization)
        .set({ onboardingCompletedAt: new Date() })
        .where(eq(organization.id, orgId));

      return { ok: true as const };
    });
  } catch (error) {
    console.error(error);
    return { ok: false, error: "Não foi possível concluir a configuração." };
  }
}
