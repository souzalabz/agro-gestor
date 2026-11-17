import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { archiveFarmAction } from "@/app/actions/farm";
import { EditFarmForm } from "@/components/farms/edit-farm-form";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import { requireSession } from "@/lib/auth";
import { formatArea, formatDate } from "@/lib/format";
import { canManageFarms } from "@/lib/rbac";
import { getFarmById } from "@/server/queries";

export default async function FarmDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession();
  const active = session.active;
  if (!active) return null;

  const { id } = await params;
  const farm = await getFarmById(session.user.id, active.membership.orgId, id);
  if (!farm) notFound();

  const canManage = canManageFarms(active.membership.role);

  return (
    <div>
      <Link
        href="/fazendas"
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Fazendas
      </Link>

      <PageHeader
        title={farm.name}
        description={[farm.city, farm.state].filter(Boolean).join(" · ") || "Localização não informada"}
        action={<Badge tone="neutral">{formatArea(farm.totalAreaHa)}</Badge>}
      />

      <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <Card>
          <CardHeader>
            <CardTitle>Dados da fazenda</CardTitle>
            <CardDescription>
              {canManage
                ? "Alterações são auditadas e sincronizadas com a equipe."
                : "Seu perfil permite apenas consulta."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {canManage ? (
              <EditFarmForm
                farmId={farm.id}
                rowVersion={Number(farm.rowVersion)}
                name={farm.name}
                city={farm.city}
                state={farm.state}
                areaHa={farm.totalAreaHa}
                notes={farm.notes}
              />
            ) : (
              <dl className="space-y-3 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Município</dt>
                  <dd>{farm.city ?? "—"}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">UF</dt>
                  <dd>{farm.state ?? "—"}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Área</dt>
                  <dd>{formatArea(farm.totalAreaHa)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Observações</dt>
                  <dd className="max-w-xs text-right">{farm.notes ?? "—"}</dd>
                </div>
              </dl>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Informações</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Criada em</dt>
                <dd>{formatDate(farm.createdAt)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Última alteração</dt>
                <dd>{formatDate(farm.updatedAt)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Fuso horário</dt>
                <dd>{farm.timezone}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Versão do cadastro</dt>
                <dd>#{Number(farm.rowVersion)}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </div>

      {canManage ? (
        <Card className="mt-5 border-red-200">
          <CardHeader>
            <CardTitle>Arquivar fazenda</CardTitle>
            <CardDescription>
              A fazenda sai das listas, mas os dados continuam preservados e
              auditados.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={archiveFarmAction}>
              <input type="hidden" name="farmId" value={farm.id} />
              <SubmitButton variant="danger" pendingLabel="Arquivando…">
                Arquivar fazenda
              </SubmitButton>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
