import { CostsClient } from "@/components/costs/costs-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";

export default async function CostsPage() {
  const session = await requireSession();
  if (!session.active) return null;

  return (
    <div>
      <PageHeader
        title="Custos"
        description="Custo por hectare calculado a partir das contas e dos centros de custo, com a origem de cada número. Funciona sem sinal."
      />
      <CostsClient />
    </div>
  );
}
