import { ReportSchedules } from "@/components/reports/report-schedules";
import { ReportsClient } from "@/components/reports/reports-client";
import { PageHeader } from "@/components/page-header";
import { requireSession } from "@/lib/auth";
import { canManageFinance, canViewFinance } from "@/lib/rbac";

export default async function ReportsPage() {
  const session = await requireSession();
  if (!session.active) return null;

  const canView = canViewFinance(session.active.membership.role);

  return (
    <div>
      <PageHeader
        title="Relatórios"
        description="Rebanho, estoque, financeiro, colheita, sanidade e custo por talhão em CSV ou PDF, gerados no aparelho."
      />
      <ReportsClient canViewFinance={canView} />
      <ReportSchedules
        canManage={canManageFinance(session.active.membership.role)}
      />
    </div>
  );
}
