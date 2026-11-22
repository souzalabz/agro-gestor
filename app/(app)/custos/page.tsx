import { CostsClient } from "@/components/costs/costs-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";
import { canManageFinance, canViewFinance } from "@/lib/rbac";

export default async function CostsPage() {
  const session = await requireSession();
  const active = session.active;
  if (!active) return null;

  if (!canViewFinance(active.membership.role)) {
    return (
      <div>
        <PageHeader
          title="Custos"
          description="Custo por hectare e por arroba."
        />
        <p className="text-sm text-muted">
          Seu papel não permite acessar os custos.
        </p>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Custos"
        description="Custo por hectare e por arroba calculados a partir das contas, dos centros de custo e das pesagens, com a origem de cada número. Funciona sem sinal."
      />
      <CostsClient
        canManage={canManageFinance(active.membership.role)}
      />
    </div>
  );
}
