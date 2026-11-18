import { DiaryClient } from "@/components/diary/diary-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";

export default async function DiaryPage() {
  const session = await requireSession();
  if (!session.active) return null;

  return (
    <div>
      <PageHeader
        title="Diário de campo"
        description="Anote ocorrências no pasto, na lavoura e no curral. Funciona sem sinal e sincroniza sozinho."
      />
      <DiaryClient />
    </div>
  );
}
