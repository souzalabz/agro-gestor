"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import type { FormState } from "@/lib/form";
import { farmSchema, farmUpdateSchema } from "@/lib/validation";
import {
  archiveFarm,
  createFarm,
  updateFarm,
} from "@/server/services/farm";

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export async function createFarmAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  if (!session.active) return { error: "Nenhuma organização ativa." };

  const parsed = farmSchema.safeParse({
    name: text(formData, "name"),
    city: text(formData, "city"),
    state: text(formData, "state"),
    totalAreaHa: text(formData, "totalAreaHa"),
    notes: text(formData, "notes"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Confira os dados." };
  }

  const result = await createFarm(
    session.user.id,
    session.active.membership.orgId,
    parsed.data,
  );

  if (!result.ok) return { error: result.error };

  revalidatePath("/fazendas");
  redirect(`/fazendas/${result.farmId}`);
}

export async function updateFarmAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  if (!session.active) return { error: "Nenhuma organização ativa." };

  const parsed = farmUpdateSchema.safeParse({
    farmId: text(formData, "farmId"),
    rowVersion: text(formData, "rowVersion"),
    name: text(formData, "name"),
    city: text(formData, "city"),
    state: text(formData, "state"),
    totalAreaHa: text(formData, "totalAreaHa"),
    notes: text(formData, "notes"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Confira os dados." };
  }

  const result = await updateFarm(
    session.user.id,
    session.active.membership.orgId,
    parsed.data,
  );

  if (!result.ok) return { error: result.error };

  revalidatePath("/fazendas");
  revalidatePath(`/fazendas/${parsed.data.farmId}`);
  return { message: "Fazenda atualizada." };
}

export async function archiveFarmAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  if (!session.active) redirect("/fazendas");

  const farmId = text(formData, "farmId");
  if (!farmId) redirect("/fazendas");

  await archiveFarm(session.user.id, session.active.membership.orgId, farmId);
  revalidatePath("/fazendas");
  redirect("/fazendas");
}
