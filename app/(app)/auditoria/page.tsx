import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireSession } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { isPrivileged, ROLE_LABELS } from "@/lib/rbac";
import { listAuditEntries } from "@/server/queries";

const TABLE_LABELS: Record<string, string> = {
  organization: "Organização",
  farm: "Fazenda",
  membership: "Membro",
  invitation: "Convite",
  field: "Talhão",
  pasture: "Pasto",
  animal: "Animal",
  weighing: "Pesagem",
  field_operation: "Operação",
  stock_movement: "Estoque",
};

const ACTION_LABELS: Record<string, string> = {
  I: "Criou",
  U: "Alterou",
  D: "Removeu",
};

const ACTION_TONES: Record<string, "success" | "accent" | "danger"> = {
  I: "success",
  U: "accent",
  D: "danger",
};

export default async function AuditPage() {
  const session = await requireSession();
  const active = session.active;
  if (!active) return null;

  if (!isPrivileged(active.membership.role)) {
    return (
      <div>
        <PageHeader
          title="Auditoria"
          description="Trilha de alterações da organização."
        />
        <EmptyState
          title="Acesso restrito"
          description={`Seu papel (${ROLE_LABELS[active.membership.role]}) não permite ver a auditoria. Fale com o proprietário ou administrador.`}
        />
      </div>
    );
  }

  const entries = await listAuditEntries(
    session.user.id,
    active.membership.orgId,
    100,
  );

  return (
    <div>
      <PageHeader
        title="Auditoria"
        description="Últimas 100 alterações registradas pelo banco, com autor e data."
      />

      <Card>
        <CardHeader>
          <CardTitle>Trilha de alterações</CardTitle>
          <CardDescription>
            A auditoria é append-only: não pode ser editada pela aplicação.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {entries.length === 0 ? (
            <EmptyState
              title="Nenhuma alteração ainda"
              description="Assim que a equipe cadastrar fazendas ou convidar pessoas, os eventos aparecem aqui."
              className="px-3 py-8"
            />
          ) : (
            <div className="-mx-5 overflow-x-auto px-5">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                    <th className="pb-2 pr-3 font-medium">Quando</th>
                    <th className="pb-2 pr-3 font-medium">Quem</th>
                    <th className="pb-2 pr-3 font-medium">Ação</th>
                    <th className="pb-2 font-medium">Recurso</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {entries.map((entry) => (
                    <tr key={entry.log.id}>
                      <td className="whitespace-nowrap py-2.5 pr-3 text-muted">
                        {formatDateTime(entry.log.occurredAt)}
                      </td>
                      <td className="py-2.5 pr-3">
                        {entry.actorName ?? "Sistema"}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge tone={ACTION_TONES[entry.log.action] ?? "neutral"}>
                          {ACTION_LABELS[entry.log.action] ?? entry.log.action}
                        </Badge>
                      </td>
                      <td className="py-2.5">
                        {TABLE_LABELS[entry.log.tableName] ?? entry.log.tableName}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
