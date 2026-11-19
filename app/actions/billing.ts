"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import type { FormState } from "@/lib/form";
import { canManageOrg } from "@/lib/rbac";
import {
  changePlan,
  createInvoice,
  markInvoicePaid,
} from "@/server/services/billing";

function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function revalidateBilling() {
  revalidatePath("/plano");
  revalidatePath("/configuracoes");
  revalidatePath("/painel");
}

export async function changePlanAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  const active = session.active;
  if (!active) return { error: "Nenhuma organização ativa." };
  if (!canManageOrg(active.membership.role)) {
    return { error: "Apenas proprietário ou administrador pode mudar o plano." };
  }

  const planCode = text(formData, "planCode");
  if (!planCode) return { error: "Escolha um plano." };
  const cycle = text(formData, "cycle") === "year" ? "year" : "month";

  const result = await changePlan(
    session.user.id,
    active.membership.orgId,
    planCode,
    cycle,
  );
  if (!result.ok) return { error: result.error };

  revalidateBilling();
  return { message: result.message ?? "Plano atualizado." };
}

export async function createInvoiceAction(
  _prev: FormState,
  _formData: FormData,
): Promise<FormState> {
  void _prev;
  void _formData;
  const session = await requireSession();
  const active = session.active;
  if (!active) return { error: "Nenhuma organização ativa." };
  if (!canManageOrg(active.membership.role)) {
    return { error: "Apenas proprietário ou administrador pode gerar fatura." };
  }

  const result = await createInvoice(
    session.user.id,
    active.membership.orgId,
  );
  if (!result.ok) return { error: result.error };

  revalidateBilling();
  return { message: result.message ?? "Fatura gerada." };
}

export async function payInvoiceAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const session = await requireSession();
  const active = session.active;
  if (!active) return { error: "Nenhuma organização ativa." };
  if (!canManageOrg(active.membership.role)) {
    return { error: "Apenas proprietário ou administrador pode baixar fatura." };
  }

  const invoiceId = text(formData, "invoiceId");
  if (!invoiceId) return { error: "Fatura inválida." };

  const result = await markInvoicePaid(
    session.user.id,
    active.membership.orgId,
    invoiceId,
  );
  if (!result.ok) return { error: result.error };

  revalidateBilling();
  return { message: result.message ?? "Fatura baixada." };
}
