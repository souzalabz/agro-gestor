import Link from "next/link";
import { BankReconciliationClient } from "@/components/finance/bank-reconciliation-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";
import { canManageFinance } from "@/lib/rbac";

export default async function BankReconciliationPage() {
  const session = await requireSession();
  const active = session.active;
  if (!active) return null;

  if (!canManageFinance(active.membership.role)) {
    return (
      <div>
        <PageHeader
          title="Conciliação bancária"
          description="Importe o extrato OFX e concilie com os títulos em aberto."
        />
        <p className="text-sm text-muted">
          Seu papel não permite conciliar lançamentos. Fale com o financeiro ou
          o proprietário.
        </p>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Conciliação bancária"
        description="Importe o extrato OFX, confira o que entrou e saiu e concilie com os títulos em aberto. O arquivo não sai do aparelho até a sincronização."
        action={
          <Link
            href="/financeiro"
            className="inline-flex h-10 items-center rounded-lg border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-canvas"
          >
            Voltar ao financeiro
          </Link>
        }
      />
      <BankReconciliationClient />
    </div>
  );
}