import Link from "next/link";
import { FinanceClient } from "@/components/finance/finance-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";
import { canManageFinance, canViewFinance } from "@/lib/rbac";

export default async function FinancePage() {
  const session = await requireSession();
  const active = session.active;
  if (!active) return null;

  if (!canViewFinance(active.membership.role)) {
    return (
      <div>
        <PageHeader
          title="Financeiro"
          description="Contas a pagar e receber, caixa e centros de custo."
        />
        <p className="text-sm text-muted">
          Seu papel não permite acessar o financeiro.
        </p>
      </div>
    );
  }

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
        canManage={canManageFinance(active.membership.role)}
      />
    </div>
  );
}
