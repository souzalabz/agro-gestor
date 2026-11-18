import { HarvestClient } from "@/components/harvest/harvest-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";

export default async function HarvestPage() {
  const session = await requireSession();
  if (!session.active) return null;

  return (
    <div>
      <PageHeader
        title="Colheita"
        description="Quantidade por talhão e safra, com produtividade em sacas por hectare e fechamento automático. Funciona sem sinal."
      />
      <HarvestClient />
    </div>
  );
}
