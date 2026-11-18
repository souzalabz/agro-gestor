import { ReproductionClient } from "@/components/repro/reproduction-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";

export default async function ReproductionPage() {
  const session = await requireSession();
  if (!session.active) return null;

  return (
    <div>
      <PageHeader
        title="Reprodução"
        description="Cio, IATF, diagnóstico de gestação, parto e aborto por matriz. Funciona sem sinal."
      />
      <ReproductionClient />
    </div>
  );
}
