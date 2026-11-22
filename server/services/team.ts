import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { asUser, getDb } from "@/db/pg";
import {
  appUser,
  invitation,
  invitationFarm,
  membership,
  membershipFarm,
  organization,
  session,
  type InvitationRow,
  type Role,
} from "@/db/schema";
import { ServiceError } from "@/lib/form";
import { canManageTeam } from "@/lib/rbac";
import { INVITE_TTL_DAYS, createSessionToken, hashToken } from "@/lib/session";
import { assertUserLimit } from "@/server/services/plan-limits";

export type TeamMutationResult =
  | { ok: true }
  | { ok: false; error: string };

export type InviteResult =
  | { ok: true; token: string }
  | { ok: false; error: string };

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

export async function inviteMember(
  userId: string,
  orgId: string,
  input: { email: string; role: Role },
): Promise<InviteResult> {
  const db = getDb();
  const email = input.email.toLowerCase();

  const existingMember = await db
    .select({ membershipId: membership.id })
    .from(appUser)
    .innerJoin(membership, eq(membership.userId, appUser.id))
    .where(
      and(
        eq(appUser.email, email),
        eq(membership.orgId, orgId),
        eq(membership.status, "active"),
        isNull(membership.deletedAt),
      ),
    )
    .limit(1);

  if (existingMember.length > 0) {
    return { ok: false, error: "Esta pessoa já faz parte da equipe." };
  }

  const token = createSessionToken();

  try {
    await asUser(userId, async (tx) => {
      const [actor] = await tx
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

      if (!actor || !canManageTeam(actor.role)) {
        throw new ServiceError("Seu perfil não permite convidar pessoas.");
      }

      const [org] = await tx
        .select({ id: organization.id })
        .from(organization)
        .where(eq(organization.id, orgId))
        .limit(1);
      if (!org) throw new ServiceError("Organização não encontrada.");

      await tx
        .update(invitation)
        .set({ status: "revoked", updatedAt: new Date() })
        .where(
          and(
            eq(invitation.orgId, orgId),
            eq(invitation.email, email),
            eq(invitation.status, "pending"),
          ),
        );

      await assertUserLimit(tx, orgId);

      await tx.insert(invitation).values({
        id: randomUUID(),
        orgId,
        email,
        role: input.role,
        tokenHash: hashToken(token),
        invitedBy: userId,
        expiresAt: new Date(
          Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000,
        ),
      });
    });

    return { ok: true, token };
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}

export async function findInvitationByToken(
  token: string,
): Promise<InvitationRow | null> {
  const rows = await getDb()
    .select()
    .from(invitation)
    .where(eq(invitation.tokenHash, hashToken(token)))
    .limit(1);
  return rows[0] ?? null;
}

export async function getInvitationPreview(token: string): Promise<{
  email: string;
  role: Role;
  orgName: string;
  status: string;
  expired: boolean;
} | null> {
  const db = getDb();
  const rows = await db
    .select({
      email: invitation.email,
      role: invitation.role,
      status: invitation.status,
      expiresAt: invitation.expiresAt,
      orgName: organization.name,
    })
    .from(invitation)
    .innerJoin(organization, eq(organization.id, invitation.orgId))
    .where(eq(invitation.tokenHash, hashToken(token)))
    .limit(1);

  if (rows.length === 0) return null;
  const row = rows[0];
  return {
    email: row.email,
    role: row.role,
    orgName: row.orgName,
    status: row.status,
    expired: row.expiresAt.getTime() <= Date.now(),
  };
}

export async function acceptInvitation(
  userId: string,
  userEmail: string,
  token: string,
): Promise<{ ok: true; orgId: string } | { ok: false; error: string }> {
  const db = getDb();
  const invite = await findInvitationByToken(token);

  if (!invite) {
    return { ok: false, error: "Convite inválido ou já utilizado." };
  }

  if (invite.status !== "pending") {
    return { ok: false, error: "Convite inválido ou já utilizado." };
  }

  if (invite.expiresAt.getTime() <= Date.now()) {
    await db
      .update(invitation)
      .set({ status: "expired", updatedAt: new Date() })
      .where(eq(invitation.id, invite.id));
    return {
      ok: false,
      error: "Este convite expirou. Peça um novo link ao administrador.",
    };
  }

  if (invite.email.toLowerCase() !== userEmail.toLowerCase()) {
    return {
      ok: false,
      error: "Este convite foi enviado para outro e-mail. Entre com o e-mail convidado.",
    };
  }

  try {
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);

      const [existing] = await tx
        .select()
        .from(membership)
        .where(
          and(
            eq(membership.orgId, invite.orgId),
            eq(membership.userId, userId),
          ),
        )
        .limit(1);

      let membershipId: string;

      if (existing) {
        if (
          existing.status === "removed" &&
          (!existing.deletedAt || invite.createdAt <= existing.deletedAt)
        ) {
          throw new ServiceError(
            "Seu acesso anterior foi removido. Peça um novo convite ao administrador.",
          );
        }

        membershipId = existing.id;
        await tx
          .update(membership)
          .set({
            role: invite.role,
            status: "active",
            deletedAt: null,
            joinedAt: new Date(),
            invitedBy: invite.invitedBy,
          })
          .where(eq(membership.id, existing.id));
      } else {
        membershipId = randomUUID();
        await tx.insert(membership).values({
          id: membershipId,
          orgId: invite.orgId,
          userId,
          role: invite.role,
          status: "active",
          invitedBy: invite.invitedBy,
          joinedAt: new Date(),
        });
      }

      const farmLinks = await tx
        .select()
        .from(invitationFarm)
        .where(eq(invitationFarm.invitationId, invite.id));

      if (farmLinks.length > 0) {
        await tx
          .insert(membershipFarm)
          .values(
            farmLinks.map((link) => ({
              id: randomUUID(),
              orgId: invite.orgId,
              membershipId,
              farmId: link.farmId,
            })),
          )
          .onConflictDoNothing();
      }

      await tx
        .update(invitation)
        .set({
          status: "accepted",
          acceptedAt: new Date(),
          acceptedBy: userId,
          updatedAt: new Date(),
        })
        .where(eq(invitation.id, invite.id));
    });

    return { ok: true, orgId: invite.orgId };
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}

export async function updateMemberRole(
  userId: string,
  orgId: string,
  membershipId: string,
  role: Role,
): Promise<TeamMutationResult> {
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

      if (!actor || !canManageTeam(actor.role)) {
        throw new ServiceError("Seu perfil não permite alterar papéis.");
      }

      const [target] = await db
        .select()
        .from(membership)
        .where(
          and(
            eq(membership.id, membershipId),
            eq(membership.orgId, orgId),
            isNull(membership.deletedAt),
          ),
        )
        .limit(1);

      if (!target) throw new ServiceError("Membro não encontrado.");
      if (target.userId === userId) {
        throw new ServiceError("Você não pode alterar o próprio papel.");
      }
      if (target.role === "owner" && actor.role !== "owner") {
        throw new ServiceError(
          "Apenas o proprietário pode alterar o papel de outro proprietário.",
        );
      }
      if (role === "owner" && actor.role !== "owner") {
        throw new ServiceError(
          "Apenas o proprietário pode promover outro proprietário.",
        );
      }

      await db
        .update(membership)
        .set({ role })
        .where(eq(membership.id, membershipId));
    });

    return { ok: true };
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}

export async function removeMember(
  userId: string,
  orgId: string,
  membershipId: string,
): Promise<TeamMutationResult> {
  try {
    const targetUserId = await asUser(userId, async (db) => {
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

      if (!actor || !canManageTeam(actor.role)) {
        throw new ServiceError("Seu perfil não permite remover pessoas.");
      }

      const [target] = await db
        .select()
        .from(membership)
        .where(
          and(
            eq(membership.id, membershipId),
            eq(membership.orgId, orgId),
            isNull(membership.deletedAt),
          ),
        )
        .limit(1);

      if (!target) throw new ServiceError("Membro não encontrado.");
      if (target.userId === userId) {
        throw new ServiceError("Use a opção de sair da organização.");
      }
      if (target.role === "owner" && actor.role !== "owner") {
        throw new ServiceError(
          "Apenas o proprietário pode remover outro proprietário.",
        );
      }

      await db
        .update(membership)
        .set({ status: "removed", deletedAt: new Date() })
        .where(eq(membership.id, membershipId));

      return target.userId;
    });

    // Revoga sessões ativas nesta organização.
    await getDb()
      .delete(session)
      .where(
        and(
          eq(session.userId, targetUserId),
          eq(session.activeOrgId, orgId),
        ),
      );

    return { ok: true };
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}

export async function rotateInvitation(
  userId: string,
  orgId: string,
  invitationId: string,
): Promise<InviteResult> {
  const token = createSessionToken();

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

      if (!actor || !canManageTeam(actor.role)) {
        throw new ServiceError("Seu perfil não permite gerar convites.");
      }

      const updated = await db
        .update(invitation)
        .set({
          tokenHash: hashToken(token),
          status: "pending",
          expiresAt: new Date(
            Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000,
          ),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(invitation.id, invitationId),
            eq(invitation.orgId, orgId),
          ),
        )
        .returning({ id: invitation.id });

      if (updated.length === 0) {
        throw new ServiceError("Convite não encontrado.");
      }
    });

    return { ok: true, token };
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}

export async function leaveOrganization(
  userId: string,
  orgId: string,
): Promise<TeamMutationResult> {
  try {
    await asUser(userId, async (db) => {
      const rows = await db
        .delete(membership)
        .where(
          and(
            eq(membership.userId, userId),
            eq(membership.orgId, orgId),
          ),
        )
        .returning({ id: membership.id });

      if (rows.length === 0) {
        throw new ServiceError(
          "Não foi possível sair. O proprietário precisa transferir a conta antes.",
        );
      }
    });

    return { ok: true };
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}
