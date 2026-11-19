import { FleetClient } from "@/components/fleet/fleet-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";
import { canManageFleet } from "@/lib/rbac";

export default async function FleetPage() {
  const session = await requireSession();
  if (!session.active) return null;

  return (
    <div>
      <PageHeader
        title="Frota"
        description="Máquinas, horímetro, combustível, manutenção e custo por hora. Funciona sem sinal."
      />
      <FleetClient canManage={canManageFleet(session.active.membership.role)} />
    </div>
  );
}
