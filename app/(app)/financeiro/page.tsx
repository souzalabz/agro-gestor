import { FinanceClient } from "@/components/finance/finance-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";
import { canManageFinance } from "@/lib/rbac";

export default async function FinancePage() {
  const session = await requireSession();
  if (!session.active) return null;

  return (
    <div>
      <PageHeader
        title="Financeiro"
        description="Contas a pagar e a receber, caixa e centros de custo. O resumo é calculado no aparelho e sincroniza sem sinal."
      />
      <FinanceClient
        canManage={canManageFinance(session.active.membership.role)}
      />
    </div>
  );
}
