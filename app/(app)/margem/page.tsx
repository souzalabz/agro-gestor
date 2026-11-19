import { MarginClient } from "@/components/margin/margin-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";

export default async function MarginPage() {
  const session = await requireSession();
  if (!session.active) return null;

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
