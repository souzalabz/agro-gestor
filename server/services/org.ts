import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { asUser, getDb } from "@/db/pg";
import { appUser, membership, organization, session } from "@/db/schema";
import { ServiceError } from "@/lib/form";
import { canManageOrg } from "@/lib/rbac";

export type MutationResult = { ok: true } | { ok: false; error: string };

function messageOf(error: unknown): string {
  if (error instanceof ServiceError) return error.message;
  if (
    error instanceof Error &&
    error.message.includes("pelo menos um owner ativo")
  ) {
    return "A organização precisa de pelo menos um proprietário ativo.";
  }
  console.error(error);
  return "Não foi possível concluir a ação.";
}

export async function updateOrganization(
  userId: string,
  orgId: string,
  input: { name: string; billingEmail: string | null },
): Promise<MutationResult> {
  try {
    await asUser(userId, async (db) => {
      const [actor] = await db
        .select()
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
        throw new ServiceError("Seu perfil não permite alterar a organização.");
      }

      await db
        .update(organization)
        .set({
          name: input.name,
          billingEmail: input.billingEmail,
        })
        .where(eq(organization.id, orgId));
    });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}

export async function updateProfile(
  userId: string,
  input: { fullName: string; phone: string | null },
): Promise<MutationResult> {
  try {
    await asUser(userId, async (db) => {
      await db
        .update(appUser)
        .set({ fullName: input.fullName, phone: input.phone })
        .where(eq(appUser.id, userId));
    });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}

export async function setActiveOrg(
  sessionId: string,
  userId: string,
  orgId: string,
): Promise<MutationResult> {
  const db = getDb();
  const rows = await db
    .select({ id: membership.id })
    .from(membership)
    .innerJoin(organization, eq(organization.id, membership.orgId))
    .where(
      and(
        eq(membership.userId, userId),
        eq(membership.orgId, orgId),
        eq(membership.status, "active"),
        isNull(membership.deletedAt),
        isNull(organization.deletedAt),
      ),
    )
    .limit(1);

  if (rows.length === 0) {
    return { ok: false, error: "Você não tem acesso a esta organização." };
  }

  await db
    .update(session)
    .set({ activeOrgId: orgId })
    .where(and(eq(session.id, sessionId), eq(session.userId, userId)));

  return { ok: true };
}
