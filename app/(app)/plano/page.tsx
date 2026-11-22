import Link from "next/link";
import { BillingClient } from "@/components/billing/billing-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";
import { canManageOrg, canViewBilling } from "@/lib/rbac";
import { getBillingOverview } from "@/server/services/billing";

export default async function BillingPage() {
  const session = await requireSession();
  const active = session.active;
  if (!active) return null;

  if (!canViewBilling(active.membership.role)) {
    return (
      <div>
        <PageHeader
          title="Plano e cobrança"
          description="Assinatura, uso e faturas."
        />
        <p className="text-sm text-muted">
          Seu papel não permite acessar a cobrança.
        </p>
      </div>
    );
  }

  const overview = await getBillingOverview(
    session.user.id,
    active.membership.orgId,
  );
  const canManage = canManageOrg(active.membership.role);

  return (
    <div>
      <PageHeader
        title="Plano e cobrança"
        description="Uso do plano, troca de assinatura e faturas com baixa manual antes do gateway."
        action={
          <Link
            href="/configuracoes"
            className="inline-flex h-10 items-center rounded-lg border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-canvas"
          >
            Configurações
          </Link>
        }
      />
      <BillingClient overview={overview} canManage={canManage} />
    </div>
  );
}
