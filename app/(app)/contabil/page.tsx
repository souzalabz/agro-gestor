import { AccountingClient } from "@/components/accounting/accounting-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";

export default async function AccountingPage() {
  const session = await requireSession();
  if (!session.active) return null;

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
