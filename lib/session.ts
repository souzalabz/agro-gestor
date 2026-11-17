import { createHash, randomBytes } from "node:crypto";

export const SESSION_ABSOLUTE_SECONDS = 60 * 60 * 24 * 30; // 30 dias
export const SESSION_IDLE_SECONDS = 60 * 60 * 24 * 14; // 14 dias
export const INVITE_TTL_DAYS = 7;

export function createSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function sessionExpiryFromNow(): Date {
  return new Date(Date.now() + SESSION_ABSOLUTE_SECONDS * 1000);
}

export function isSessionExpired(
  expiresAt: Date,
  lastSeenAt: Date,
  now = Date.now(),
): boolean {
  return (
    expiresAt.getTime() <= now ||
    now - lastSeenAt.getTime() > SESSION_IDLE_SECONDS * 1000
  );
}
