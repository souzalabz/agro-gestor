import { AccountingClient } from "@/components/accounting/accounting-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";
import { canViewFinance } from "@/lib/rbac";

export default async function AccountingPage() {
  const session = await requireSession();
  const active = session.active;
  if (!active) return null;

  if (!canViewFinance(active.membership.role)) {
    return (
      <div>
        <PageHeader
          title="Contábil"
          description="Livro de competência e livro caixa em CSV."
        />
        <p className="text-sm text-muted">
          Seu papel não permite acessar a exportação contábil.
        </p>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Contábil"
        description="Livro de competência e livro caixa em CSV, com contas sugeridas, centro de custo e conta bancária. Funciona offline."
      />
      <AccountingClient />
    </div>
  );
}
