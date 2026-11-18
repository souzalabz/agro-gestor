import { resolveConflictAction } from "@/app/actions/conflicts";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { canResolveConflicts, ROLE_LABELS } from "@/lib/rbac";
import { listPendingConflicts } from "@/server/services/sync";

const TABLE_LABELS: Record<string, string> = {
  animal: "Animal",
  farm: "Fazenda",
  field: "Talhão",
  lot: "Lote",
  item: "Insumo",
  warehouse: "Depósito",
};

export default async function ConflictsPage() {
  const session = await requireSession();
  const active = session.active;
  if (!active) return null;

  if (!canResolveConflicts(active.membership.role)) {
    return (
      <div>
        <PageHeader
          title="Conflitos de sincronização"
          description="Edições feitas offline que colidiram com outra alteração."
        />
        <EmptyState
          title="Acesso restrito"
          description={`Seu papel (${ROLE_LABELS[active.membership.role]}) não permite resolver conflitos. Fale com o gerente.`}
        />
      </div>
    );
  }

  const conflicts = await listPendingConflicts(
    session.user.id,
    active.membership.orgId,
  );

  return (
    <div>
      <PageHeader
        title="Conflitos de sincronização"
        description="Quando duas pessoas editam o mesmo cadastro offline, a decisão fica registrada aqui."
      />

      {conflicts.length === 0 ? (
        <EmptyState
          title="Nenhum conflito pendente"
          description="Edições concorrentes aparecem aqui para revisão."
        />
      ) : (
        <div className="space-y-4">
          {conflicts.map((conflict) => {
            const client = conflict.clientPayload as Record<string, unknown>;
            const server = conflict.serverPayload as Record<string, unknown>;

            return (
              <Card key={conflict.id}>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle>
                      {TABLE_LABELS[conflict.tableName] ?? conflict.tableName}{" "}
                      <span className="text-xs font-normal text-muted">
                        #{conflict.rowId.slice(0, 8)}
                      </span>
                    </CardTitle>
                    <Badge tone="accent">Pendente</Badge>
                  </div>
                  <CardDescription>
                    Base local #{conflict.baseVersion ?? "—"} · registrado em{" "}
                    {formatDateTime(conflict.createdAt)}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-line bg-canvas p-3">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted">
                        Versão do aparelho
                      </p>
                      <pre className="mt-1 overflow-x-auto text-xs">
                        {JSON.stringify(client, null, 2)}
                      </pre>
                    </div>
                    <div className="rounded-lg border border-line bg-surface p-3">
                      <p className="text-xs font-medium uppercase tracking-wide text-muted">
                        Versão do sistema
                      </p>
                      <pre className="mt-1 overflow-x-auto text-xs">
                        {JSON.stringify(server, null, 2)}
                      </pre>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <form action={resolveConflictAction}>
                      <input
                        type="hidden"
                        name="conflictId"
                        value={conflict.id}
                      />
                      <input type="hidden" name="mode" value="local" />
                      <Button type="submit" size="sm">
                        Aplicar versão do aparelho
                      </Button>
                    </form>
                    <form action={resolveConflictAction}>
                      <input
                        type="hidden"
                        name="conflictId"
                        value={conflict.id}
                      />
                      <input type="hidden" name="mode" value="server" />
                      <Button type="submit" size="sm" variant="secondary">
                        Manter versão do sistema
                      </Button>
                    </form>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
