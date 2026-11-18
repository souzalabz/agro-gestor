import { ImportClient } from "@/components/import/import-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";
import { canManageInventory, ROLE_LABELS } from "@/lib/rbac";

export default async function ImportPage() {
  const session = await requireSession();
  const active = session.active;
  if (!active) return null;

  if (!canManageInventory(active.membership.role)) {
    return (
      <div>
        <PageHeader
          title="Importar planilha"
          description="Importe talhões, animais e estoque a partir de CSV."
        />
        <p className="text-sm text-muted">
          Seu papel ({ROLE_LABELS[active.membership.role]}) não permite
          importar. Fale com o gerente ou proprietário.
        </p>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Importar planilha"
        description="Traga o histórico do produtor: talhões, animais e estoque inicial em CSV."
      />
      <ImportClient />
    </div>
  );
}
