import Link from "next/link";
import { OnboardingClient } from "@/components/onboarding/onboarding-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";
import { canManageOrg } from "@/lib/rbac";
import { getOnboardingState } from "@/server/services/onboarding";

export default async function OnboardingPage() {
  const session = await requireSession();
  const active = session.active;
  if (!active) return null;

  const state = await getOnboardingState(
    session.user.id,
    active.membership.orgId,
  );

  return (
    <div>
      <PageHeader
        title="Vamos configurar sua fazenda"
        description="Dois passos obrigatórios e um recomendado para o primeiro custo aparecer com dado real."
        action={
          <Link
            href="/painel"
            className="inline-flex h-10 items-center rounded-lg border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-canvas"
          >
            Ir ao painel
          </Link>
        }
      />
      <OnboardingClient
        state={state}
        canManage={canManageOrg(active.membership.role)}
        trialEndsAt={active.organization.trialEndsAt?.toISOString() ?? null}
      />
    </div>
  );
}
