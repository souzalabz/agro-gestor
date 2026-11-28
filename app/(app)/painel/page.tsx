import Link from "next/link";
import { ArrowRight, CheckCircle2, Circle } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader, StatCard } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { OperationDashboard } from "@/components/dashboard/operation-dashboard";
import { requireSession } from "@/lib/auth";
import { formatArea, relativeTime, sumArea } from "@/lib/format";
import { isPrivileged, canViewFinance } from "@/lib/rbac";
import { listAuditEntries, listFarms, listTeam } from "@/server/queries";

const TABLE_LABELS: Record<string, string> = {
  farm: "Fazenda",
  membership: "Membro",
  invitation: "Convite",
  organization: "Organização",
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

export default async function DashboardPage() {
  const session = await requireSession();
  const active = session.active;
  if (!active) return null;

  const orgId = active.membership.orgId;
  const [farms, team, audit] = await Promise.all([
    listFarms(session.user.id, orgId),
    listTeam(session.user.id, orgId),
    isPrivileged(active.membership.role)
      ? listAuditEntries(session.user.id, orgId, 6)
      : Promise.resolve([]),
  ]);

  const area = sumArea(farms.map((item) => item.totalAreaHa));
  const firstName = session.user.fullName.split(" ")[0] || "produtor";

  const checklist = [
    {
      label: "Cadastrar uma fazenda com área",
      done: farms.some((item) => Number(item.totalAreaHa ?? 0) > 0),
      href: "/fazendas",
    },
    {
      label: "Convidar alguém para a equipe",
      done: team.length > 1,
      href: "/equipe",
    },
    {
      label: "Completar seu telefone",
      done: Boolean(session.user.phone),
      href: "/configuracoes",
    },
  ];
  const doneCount = checklist.filter((item) => item.done).length;

  return (
    <div>
      <PageHeader
        title={`Olá, ${firstName}`}
        description={`${active.organization.name} · ${ROLE_LABEL(active.membership.role)} · plano ${active.organization.planCode}`}
        action={
          <Link href="/fazendas" className={buttonClass({ size: "sm" })}>
            Ver fazendas
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Fazendas"
          value={String(farms.length)}
          hint={farms.length === 0 ? "Comece cadastrando a sede" : "ativas"}
        />
        <StatCard label="Área total" value={formatArea(area)} hint="soma dos cadastros" />
        <StatCard
          label="Equipe"
          value={String(team.length)}
          hint={team.length <= 1 ? "só você por enquanto" : "pessoas ativas"}
        />
      </div>

      <OperationDashboard
        orgName={active.organization.name}
        canViewFinance={canViewFinance(active.membership.role)}
      />

      {!active.organization.onboardingCompletedAt ? (
        <Card className="mt-5">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-5">
            <div>
              <p className="text-sm font-medium">Termine a configuração inicial</p>
              <p className="text-sm text-muted">
                Confirme a área da fazenda, registre o primeiro animal ou
                talhão e convide sua equipe.
              </p>
            </div>
            <Link href="/comecar" className={buttonClass({ size: "sm" })}>
              Continuar configuração
            </Link>
          </CardContent>
        </Card>
      ) : null}

      <div className="mt-6 grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader>
            <CardTitle>Primeiros passos</CardTitle>
            <CardDescription>
              {doneCount} de {checklist.length} concluídos para deixar a conta
              pronta.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1">
              {checklist.map((item) => (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    className="flex items-center gap-3 rounded-lg px-2 py-2.5 text-sm hover:bg-brand-50"
                  >
                    {item.done ? (
                      <CheckCircle2
                        className="size-5 shrink-0 text-brand-600"
                        aria-hidden
                      />
                    ) : (
                      <Circle className="size-5 shrink-0 text-line" aria-hidden />
                    )}
                    <span className={item.done ? "text-muted line-through" : ""}>
                      {item.label}
                    </span>
                    <ArrowRight className="ml-auto size-4 text-muted" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Atividade recente</CardTitle>
            <CardDescription>Quem mudou o quê nesta organização.</CardDescription>
          </CardHeader>
          <CardContent>
            {audit.length === 0 ? (
              <p className="text-sm text-muted">
                Nenhuma atividade registrada ainda. Cadastre uma fazenda para
                começar.
              </p>
            ) : (
              <ul className="space-y-3">
                {audit.map((entry) => (
                  <li key={entry.log.id} className="flex items-start gap-2.5">
                    <span className="mt-1 size-1.5 shrink-0 rounded-full bg-brand-400" />
                    <div className="min-w-0">
                      <p className="truncate text-sm">
                        <span className="font-medium">
                          {entry.actorName ?? "Sistema"}
                        </span>{" "}
                        {ACTION_LABELS[entry.log.action]?.toLowerCase() ?? "alterou"}{" "}
                        {TABLE_LABELS[entry.log.tableName]?.toLowerCase() ??
                          entry.log.tableName}
                      </p>
                      <p className="text-xs text-muted">
                        {relativeTime(entry.log.occurredAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-5">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-5">
          <div>
            <p className="text-sm font-medium">Sua organização hoje</p>
            <p className="text-sm text-muted">
              {farms.length} fazenda(s), {team.length} pessoa(s),{" "}
              {formatArea(area)} cadastrados.
            </p>
          </div>
          <Badge tone={active.organization.status === "trial" ? "accent" : "brand"}>
            {active.organization.status === "trial" ? "Em avaliação" : "Ativa"}
          </Badge>
        </CardContent>
      </Card>
    </div>
  );
}

function ROLE_LABEL(role: string): string {
  const labels: Record<string, string> = {
    owner: "proprietário",
    admin: "administrador",
    manager: "gerente",
    agronomist: "agrônomo",
    field_worker: "campo",
    finance: "financeiro",
    readonly: "somente leitura",
  };
  return labels[role] ?? role;
}
