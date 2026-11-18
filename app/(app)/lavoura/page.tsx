import { AgricultureClient } from "@/components/agriculture/agriculture-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";
import { canManageAgriculture } from "@/lib/rbac";

export default async function AgriculturePage() {
  const session = await requireSession();
  if (!session.active) return null;

  return (
    <div>
      <PageHeader
        title="Lavoura"
        description="Talhões e operações de campo. Registre o que foi feito, mesmo sem sinal."
      />
      <AgricultureClient
        canManage={canManageAgriculture(session.active.membership.role)}
      />
    </div>
  );
}
