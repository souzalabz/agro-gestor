import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db/pg";
import {
  appUser,
  membership,
  organization,
  session,
  type MembershipRow,
  type OrganizationRow,
  type UserRow,
} from "@/db/schema";
import { sessionCookieName } from "./cookies";
import {
  hashToken,
  isSessionExpired,
  SESSION_ABSOLUTE_SECONDS,
} from "./session";

export type MembershipWithOrg = {
  membership: MembershipRow;
  organization: OrganizationRow;
};

export type SessionUser = Omit<UserRow, "passwordHash">;

export type SessionContext = {
  sessionId: string;
  user: SessionUser;
  memberships: MembershipWithOrg[];
  active: MembershipWithOrg | null;
};

const LAST_SEEN_THROTTLE_MS = 10 * 60 * 1000;

export async function getSession(): Promise<SessionContext | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName())?.value;
  if (!token) return null;

  const db = getDb();
  const rows = await db
    .select({
      session,
      user: {
        id: appUser.id,
        email: appUser.email,
        fullName: appUser.fullName,
        phone: appUser.phone,
        locale: appUser.locale,
        avatarUrl: appUser.avatarUrl,
        lastSeenAt: appUser.lastSeenAt,
        createdAt: appUser.createdAt,
        updatedAt: appUser.updatedAt,
        isPlatformAdmin: appUser.isPlatformAdmin,
      },
    })
    .from(session)
    .innerJoin(appUser, eq(appUser.id, session.userId))
    .where(eq(session.tokenHash, hashToken(token)))
    .limit(1);

  if (rows.length === 0) return null;

  const { session: currentSession, user } = rows[0];
  const now = Date.now();

  if (
    isSessionExpired(currentSession.expiresAt, currentSession.lastSeenAt, now)
  ) {
    await db.delete(session).where(eq(session.id, currentSession.id));
    return null;
  }

  const memberships = await db
    .select({ membership, organization })
    .from(membership)
    .innerJoin(organization, eq(organization.id, membership.orgId))
    .where(
      and(
        eq(membership.userId, user.id),
        eq(membership.status, "active"),
        isNull(membership.deletedAt),
        isNull(organization.deletedAt),
      ),
    )
    .orderBy(membership.createdAt);

  const active =
    memberships.find(
      (item) => item.membership.orgId === currentSession.activeOrgId,
    ) ??
    memberships[0] ??
    null;

  const shouldUpdateActive =
    active !== null && active.membership.orgId !== currentSession.activeOrgId;
  const shouldTouch =
    now - currentSession.lastSeenAt.getTime() > LAST_SEEN_THROTTLE_MS;

  if (shouldUpdateActive || shouldTouch) {
    await db
      .update(session)
      .set({
        activeOrgId: active?.membership.orgId ?? null,
        ...(shouldTouch ? { lastSeenAt: new Date(now) } : {}),
      })
      .where(eq(session.id, currentSession.id));
  }

  return {
    sessionId: currentSession.id,
    user,
    memberships,
    active,
  };
}

export async function requireSession(): Promise<SessionContext> {
  const context = await getSession();
  if (!context) redirect("/login");
  return context;
}

export async function requireActiveOrg(): Promise<
  SessionContext & { active: MembershipWithOrg }
> {
  const context = await requireSession();
  if (!context.active) redirect("/painel");
  return context as SessionContext & { active: MembershipWithOrg };
}

export async function startSessionCookie(token: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(sessionCookieName(), token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_ABSOLUTE_SECONDS,
  });
}

export async function endSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(sessionCookieName());
}
