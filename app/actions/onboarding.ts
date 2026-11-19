"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import type { FormState } from "@/lib/form";
import { canManageOrg } from "@/lib/rbac";
import { completeOnboarding } from "@/server/services/onboarding";

export async function completeOnboardingAction(
  _prev: FormState,
  _formData: FormData,
): Promise<FormState> {
  void _prev;
  void _formData;
  const session = await requireSession();
  const active = session.active;
  if (!active) return { error: "Nenhuma organização ativa." };
  if (!canManageOrg(active.membership.role)) {
    return {
      error: "Apenas proprietário ou administrador pode concluir a configuração.",
    };
  }

  const result = await completeOnboarding(
    session.user.id,
    active.membership.orgId,
  );
  if (!result.ok) return { error: result.error };

  revalidatePath("/comecar");
  revalidatePath("/painel");
  return { message: "Configuração concluída. Bom trabalho!" };
}
