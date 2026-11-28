import "server-only";
import { and, asc, desc, eq, gt, isNull, ne } from "drizzle-orm";
import { asUser } from "@/db/pg";
import { appUser, auditLog, farm, invitation, membership } from "@/db/schema";

export async function listFarms(userId: string, orgId: string) {
  return asUser(userId, (db) =>
    db
      .select()
      .from(farm)
      .where(and(eq(farm.orgId, orgId), isNull(farm.deletedAt)))
      .orderBy(asc(farm.name)),
  );
}

export async function getFarmById(
  userId: string,
  orgId: string,
  farmId: string,
) {
  const rows = await asUser(userId, (db) =>
    db
      .select()
      .from(farm)
      .where(
        and(
          eq(farm.id, farmId),
          eq(farm.orgId, orgId),
          isNull(farm.deletedAt),
        ),
      )
      .limit(1),
  );
  return rows[0] ?? null;
}

export async function listTeam(userId: string, orgId: string) {
  return asUser(userId, (db) =>
    db
      .select({
        membership,
        user: {
          id: appUser.id,
          email: appUser.email,
          fullName: appUser.fullName,
        },
      })
      .from(membership)
      .innerJoin(appUser, eq(appUser.id, membership.userId))
      .where(
        and(
          eq(membership.orgId, orgId),
          ne(membership.status, "removed"),
          isNull(membership.deletedAt),
        ),
      )
      .orderBy(asc(appUser.fullName)),
  );
}

export async function listPendingInvitations(userId: string, orgId: string) {
  return asUser(userId, (db) =>
    db
      .select({
        id: invitation.id,
        orgId: invitation.orgId,
        email: invitation.email,
        role: invitation.role,
        status: invitation.status,
        invitedBy: invitation.invitedBy,
        expiresAt: invitation.expiresAt,
        createdAt: invitation.createdAt,
        updatedAt: invitation.updatedAt,
      })
      .from(invitation)
      .where(
        and(
          eq(invitation.orgId, orgId),
          eq(invitation.status, "pending"),
          gt(invitation.expiresAt, new Date()),
        ),
      )
      .orderBy(desc(invitation.createdAt)),
  );
}

export async function listAuditEntries(
  userId: string,
  orgId: string,
  limit = 100,
) {
  return asUser(userId, (db) =>
    db
      .select({ log: auditLog, actorName: appUser.fullName })
      .from(auditLog)
      .leftJoin(appUser, eq(appUser.id, auditLog.actorUserId))
      .where(eq(auditLog.orgId, orgId))
      .orderBy(desc(auditLog.occurredAt))
      .limit(limit),
  );
}
