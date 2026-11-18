import { HealthClient } from "@/components/health/health-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";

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
    </div>
  );
}
