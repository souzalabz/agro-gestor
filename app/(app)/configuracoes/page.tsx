import Link from "next/link";
import { OrgForm } from "@/components/settings/org-form";
import { ProfileForm } from "@/components/settings/profile-form";
import { PageHeader } from "@/components/page-header";
import { LeaveOrgForm } from "@/components/team/leave-org-form";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireSession } from "@/lib/auth";
import { formatDate, formatPhone } from "@/lib/format";
import { planStatusLabel } from "@/lib/plans";
import { ROLE_LABELS, canManageOrg } from "@/lib/rbac";

const PLAN_NAMES: Record<string, string> = {
  trial: "Avaliação",
  essencial: "Essencial",
  profissional: "Profissional",
};

export default async function SettingsPage() {
  const session = await requireSession();
  const active = session.active;
  if (!active) return null;

  const canManage = canManageOrg(active.membership.role);
  const org = active.organization;

  return (
    <div>
      <PageHeader
        title="Configurações"
        description="Organização, seu perfil e plano. Alterações sensíveis ficam na auditoria."
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Organização</CardTitle>
            <CardDescription>
              {canManage
                ? "Nome exibido para toda a equipe."
                : "Apenas proprietário ou administrador pode editar."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {canManage ? (
              <OrgForm name={org.name} billingEmail={org.billingEmail} />
            ) : (
              <dl className="space-y-3 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Nome</dt>
                  <dd>{org.name}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Identificador</dt>
                  <dd className="font-mono text-xs">{org.slug}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Seu papel</dt>
                  <dd>{ROLE_LABELS[active.membership.role]}</dd>
                </div>
              </dl>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Meu perfil</CardTitle>
            <CardDescription>
              Nome e telefone usados no contato da equipe.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ProfileForm
              fullName={session.user.fullName}
              phone={session.user.phone}
              email={session.user.email}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Plano</CardTitle>
            <CardDescription>
              Assinatura, uso e faturas ficam em Plano e cobrança.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <dl className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted">Plano</dt>
                <dd>
                  <Badge tone={org.status === "trial" ? "accent" : "brand"}>
                    {PLAN_NAMES[org.planCode] ?? org.planCode}
                  </Badge>
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Situação</dt>
                <dd>{planStatusLabel(org.status)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Avaliação até</dt>
                <dd>{formatDate(org.trialEndsAt)}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted">Criada em</dt>
                <dd>{formatDate(org.createdAt)}</dd>
              </div>
            </dl>
            <Link
              href="/plano"
              className="text-sm font-medium text-brand-700 hover:text-brand-800"
            >
              Ver plano, uso e faturas
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Sessão e acesso</CardTitle>
            <CardDescription>
              Você está conectado como {session.user.email}.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {active.membership.role !== "owner" ? (
              <div className="space-y-2">
                <p className="text-sm text-muted">
                  Ao sair, você perde o acesso a {org.name} imediatamente.
                </p>
                <LeaveOrgForm />
              </div>
            ) : (
              <p className="text-sm text-muted">
                Como proprietário, você não pode sair da organização. Transfira
                a propriedade antes.
              </p>
            )}
            <p className="text-xs text-muted">
              Telefone atual: {formatPhone(session.user.phone)}
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
