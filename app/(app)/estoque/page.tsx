import { InventoryClient } from "@/components/inventory/inventory-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";
import { canManageInventory } from "@/lib/rbac";

export default async function InventoryPage() {
  const session = await requireSession();
  if (!session.active) return null;

  return (
    <div>
      <PageHeader
        title="Estoque"
        description="Insumos, depósitos e baixas de campo. O saldo é calculado pelos movimentos e funciona sem sinal."
      />
      <InventoryClient
        canManage={canManageInventory(session.active.membership.role)}
      />
    </div>
  );
}
