import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { getDb, type Db } from "@/db/pg";
import {
  appUser,
  farm,
  membership,
  organization,
  session,
} from "@/db/schema";
import { hashPassword, verifyPassword } from "@/lib/password";
import {
  createSessionToken,
  hashToken,
  sessionExpiryFromNow,
} from "@/lib/session";

type AuthResult =
  | { ok: true; token: string }
  | { ok: false; error: string };

function slugify(name: string): string {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return base.length > 0 ? base : "fazenda";
}

async function uniqueSlug(db: Db, name: string): Promise<string> {
  const base = slugify(name);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = attempt === 0 ? base : `${base}-${attempt + 1}`;
    const existing = await db
      .select({ id: organization.id })
      .from(organization)
      .where(eq(organization.slug, candidate))
      .limit(1);
    if (existing.length === 0) return candidate;
  }
  return `${base}-${randomUUID().slice(0, 4)}`;
}

export async function createSession(
  userId: string,
  activeOrgId: string | null,
  userAgent?: string | null,
): Promise<string> {
  const token = createSessionToken();
  await getDb()
    .insert(session)
    .values({
      id: randomUUID(),
      userId,
      tokenHash: hashToken(token),
      activeOrgId,
      userAgent: userAgent ?? null,
      expiresAt: sessionExpiryFromNow(),
    });
  return token;
}

export async function signup(input: {
  fullName: string;
  email: string;
  password: string;
  orgName: string;
}): Promise<AuthResult> {
  const db = getDb();
  const email = input.email.toLowerCase();

  const existing = await db
    .select({ id: appUser.id })
    .from(appUser)
    .where(eq(appUser.email, email))
    .limit(1);

  if (existing.length > 0) {
    return {
      ok: false,
      error: "Já existe uma conta com este e-mail. Entre para continuar.",
    };
  }

  const userId = randomUUID();
  const orgId = randomUUID();
  const membershipId = randomUUID();
  const farmId = randomUUID();
  const passwordHash = await hashPassword(input.password);
  const slug = await uniqueSlug(db, input.orgName);
  const now = new Date();
  const trialEndsAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

  try {
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
      await tx.insert(appUser).values({
        id: userId,
        email,
        passwordHash,
        fullName: input.fullName,
      });
      await tx.insert(organization).values({
        id: orgId,
        name: input.orgName,
        slug,
        planCode: "trial",
        status: "trial",
        trialEndsAt,
      });
      await tx.insert(membership).values({
        id: membershipId,
        orgId,
        userId,
        role: "owner",
        status: "active",
        joinedAt: now,
      });
      await tx.insert(farm).values({
        id: farmId,
        orgId,
        name: "Sede",
      });
    });
  } catch (error) {
    console.error("Falha no cadastro:", error);
    return {
      ok: false,
      error: "Não foi possível criar a conta agora. Tente novamente.",
    };
  }

  const token = await createSession(userId, orgId, null);
  return { ok: true, token };
}

export async function login(
  input: { email: string; password: string },
  userAgent?: string | null,
): Promise<AuthResult> {
  const db = getDb();
  const genericError = {
    ok: false as const,
    error: "E-mail ou senha inválidos.",
  };

  const rows = await db
    .select()
    .from(appUser)
    .where(eq(appUser.email, input.email.toLowerCase()))
    .limit(1);

  if (rows.length === 0) return genericError;

  const user = rows[0];
  const valid = await verifyPassword(input.password, user.passwordHash);
  if (!valid) return genericError;

  const memberships = await db
    .select()
    .from(membership)
    .where(
      and(
        eq(membership.userId, user.id),
        eq(membership.status, "active"),
      ),
    )
    .orderBy(membership.createdAt)
    .limit(1);

  const token = await createSession(
    user.id,
    memberships[0]?.orgId ?? null,
    userAgent,
  );

  await db
    .update(appUser)
    .set({ lastSeenAt: new Date() })
    .where(eq(appUser.id, user.id));

  return { ok: true, token };
}

export async function logout(sessionId: string): Promise<void> {
  await getDb().delete(session).where(eq(session.id, sessionId));
}
