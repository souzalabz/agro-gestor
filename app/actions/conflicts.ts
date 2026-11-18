"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { dismissConflict, resolveConflict } from "@/server/services/sync";

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export async function resolveConflictAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  if (!session.active) return;

  const conflictId = text(formData, "conflictId");
  const mode = text(formData, "mode") === "local" ? "local" : "server";
  if (!conflictId) return;

  await resolveConflict(
    session.user.id,
    session.active.membership.orgId,
    conflictId,
    mode,
  );

  revalidatePath("/conflitos");
}

export async function dismissConflictAction(
  conflictId: string,
): Promise<void> {
  const session = await requireSession();
  if (!session.active || !conflictId) return;

  await dismissConflict(
    session.user.id,
    session.active.membership.orgId,
    conflictId,
  );

  revalidatePath("/conflitos");
}
