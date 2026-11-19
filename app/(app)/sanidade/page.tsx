import { HealthClient } from "@/components/health/health-client";
import { VaccinationPlans } from "@/components/health/vaccination-plans";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";
import { canPlanHealth } from "@/lib/rbac";

export default async function HealthPage() {
  const session = await requireSession();
  if (!session.active) return null;

  return (
    <div>
      <PageHeader
        title="Sanidade"
        description="Vacinas, vermífugos e tratamentos com carência. Funciona sem sinal e avisa a data de liberação."
      />
      <HealthClient />
      <VaccinationPlans
        canManage={canPlanHealth(session.active.membership.role)}
      />
    </div>
  );
}
