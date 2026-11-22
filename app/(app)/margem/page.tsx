import { MarginClient } from "@/components/margin/margin-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";
import { canViewFinance } from "@/lib/rbac";

export default async function MarginPage() {
  const session = await requireSession();
  const active = session.active;
  if (!active) return null;

  if (!canViewFinance(active.membership.role)) {
    return (
      <div>
        <PageHeader
          title="Margem"
          description="Receita menos custo por safra, lote e atividade."
        />
        <p className="text-sm text-muted">
          Seu papel não permite acessar a margem.
        </p>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Margem"
        description="Receita menos custo por safra, lote e atividade, com a origem de cada número. Funciona sem sinal."
      />
      <MarginClient />
    </div>
  );
}
