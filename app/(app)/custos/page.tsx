import { CostsClient } from "@/components/costs/costs-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";
import { canManageFinance } from "@/lib/rbac";

export default async function CostsPage() {
  const session = await requireSession();
  if (!session.active) return null;

  return (
    <div>
      <PageHeader
        title="Custos"
        description="Custo por hectare e por arroba calculados a partir das contas, dos centros de custo e das pesagens, com a origem de cada número. Funciona sem sinal."
      />
      <CostsClient
        canManage={canManageFinance(session.active.membership.role)}
      />
    </div>
  );
}
