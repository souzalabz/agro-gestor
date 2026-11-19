import Link from "next/link";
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
        action={
          <Link
            href="/financeiro/conciliacao"
            className="inline-flex h-10 items-center rounded-lg bg-brand-700 px-4 text-sm font-medium text-white hover:bg-brand-800"
          >
            Conciliação OFX
          </Link>
        }
      />
      <FinanceClient
        canManage={canManageFinance(session.active.membership.role)}
      />
    </div>
  );
}
