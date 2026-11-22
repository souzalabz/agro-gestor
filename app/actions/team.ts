"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import type { FormState } from "@/lib/form";
import { safeHost, safeNextPath } from "@/lib/safe-redirect";
import { assignableRoleSchema, inviteSchema } from "@/lib/validation";
import { setActiveOrg } from "@/server/services/org";
import {
  acceptInvitation,
  inviteMember,
  leaveOrganization,
  removeMember,
  updateMemberRole,
} from "@/server/services/team";
import type { Role } from "@/db/schema";

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function safeNext(value: string): string {
  return safeNextPath(value);
}

async function appOrigin(): Promise<string> {
  const configured = (
    process.env.APP_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    ""
  ).trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === "https:" || url.protocol === "http:") {
        return url.origin;
      }
    } catch {
      // Cai para a origem da requisição sanitizada.
    }
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "APP_URL é obrigatório em produção para gerar links de convite seguros.",
    );
  }

  const headerStore = await headers();
  const host = safeHost(headerStore.get("host")) ?? "localhost:3000";
  const forwarded = headerStore.get("x-forwarded-proto");
  const proto =
    forwarded === "http"
      ? "http"
      : forwarded === "https"
        ? "https"
        : host.startsWith("localhost") || host.startsWith("127.")
          ? "http"
          : "https";
  return `${proto}://${host}`;
}

export async function inviteAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  if (!session.active) return { error: "Nenhuma organização ativa." };

  const parsed = inviteSchema.safeParse({
    email: text(formData, "email"),
    role: text(formData, "role"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Confira os dados." };
  }

  const result = await inviteMember(
    session.user.id,
    session.active.membership.orgId,
    { email: parsed.data.email, role: parsed.data.role as Role },
  );

  if (!result.ok) return { error: result.error };

  revalidatePath("/equipe");
  const origin = await appOrigin();
  return {
    message: "Convite criado. Envie o link para a pessoa.",
    link: `${origin}/convite/${result.token}`,
  };
}

export async function acceptInviteAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  const token = text(formData, "token");
  const next = safeNext(text(formData, "next"));

  if (!token) return { error: "Convite inválido." };

  const result = await acceptInvitation(session.user.id, session.user.email, token);
  if (!result.ok) return { error: result.error };

  await setActiveOrg(session.sessionId, session.user.id, result.orgId);
  revalidatePath("/", "layout");
  redirect(next);
}

export async function updateRoleAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  if (!session.active) redirect("/equipe");

  const membershipId = text(formData, "membershipId");
  const role = assignableRoleSchema.safeParse(text(formData, "role"));

  if (!membershipId || !role.success) redirect("/equipe");

  await updateMemberRole(
    session.user.id,
    session.active.membership.orgId,
    membershipId,
    role.data as Role,
  );

  revalidatePath("/equipe");
  redirect("/equipe");
}

export async function removeMemberAction(formData: FormData): Promise<void> {
  const session = await requireSession();
  if (!session.active) redirect("/equipe");

  const membershipId = text(formData, "membershipId");
  if (!membershipId) redirect("/equipe");

  await removeMember(
    session.user.id,
    session.active.membership.orgId,
    membershipId,
  );

  revalidatePath("/equipe");
  redirect("/equipe");
}

export async function leaveOrgAction(): Promise<void> {
  const session = await requireSession();
  if (!session.active) redirect("/painel");

  await leaveOrganization(
    session.user.id,
    session.active.membership.orgId,
  );

  revalidatePath("/", "layout");
  redirect("/painel");
}
