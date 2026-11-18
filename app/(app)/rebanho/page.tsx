import { HerdClient } from "@/components/herd/herd-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";

export default async function HerdPage() {
  const session = await requireSession();
  if (!session.active) return null;

  return (
    <div>
      <PageHeader
        title="Rebanho"
        description="Cadastre animais e registre pesagens no curral, mesmo sem sinal. O GMD é calculado no aparelho."
      />
      <HerdClient />
    </div>
  );
}
