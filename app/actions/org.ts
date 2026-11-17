"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import type { FormState } from "@/lib/form";
import { orgSchema, profileSchema } from "@/lib/validation";
import {
  setActiveOrg,
  updateOrganization,
  updateProfile,
} from "@/server/services/org";

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export async function updateOrgAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  if (!session.active) return { error: "Nenhuma organização ativa." };

  const parsed = orgSchema.safeParse({
    name: text(formData, "name"),
    billingEmail: text(formData, "billingEmail"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Confira os dados." };
  }

  const result = await updateOrganization(
    session.user.id,
    session.active.membership.orgId,
    parsed.data,
  );

  if (!result.ok) return { error: result.error };

  revalidatePath("/configuracoes");
  revalidatePath("/painel");
  return { message: "Organização atualizada." };
}

export async function updateProfileAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();

  const parsed = profileSchema.safeParse({
    fullName: text(formData, "fullName"),
    phone: text(formData, "phone"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Confira os dados." };
  }

  const result = await updateProfile(session.user.id, parsed.data);
  if (!result.ok) return { error: result.error };

  revalidatePath("/configuracoes");
  revalidatePath("/", "layout");
  return { message: "Perfil atualizado." };
}

export async function switchOrgAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  const orgId = text(formData, "orgId");
  if (!orgId) redirect("/painel");

  await setActiveOrg(session.sessionId, session.user.id, orgId);
  redirect("/painel");
}
