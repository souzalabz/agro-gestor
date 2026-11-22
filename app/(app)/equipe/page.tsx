import { LeaveOrgForm } from "@/components/team/leave-org-form";
import { PageHeader } from "@/components/page-header";
import { InviteForm } from "@/components/team/invite-form";
import { RoleBadge } from "@/components/role-badge";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Select } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/empty-state";
import { SubmitButton } from "@/components/ui/submit-button";
import { removeMemberAction, updateRoleAction } from "@/app/actions/team";
import { requireSession } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { ASSIGNABLE_ROLES, ROLE_LABELS, canManageTeam, canViewTeam } from "@/lib/rbac";
import { listPendingInvitations, listTeam } from "@/server/queries";

export default async function TeamPage() {
  const session = await requireSession();
  const active = session.active;
  if (!active) return null;

  const orgId = active.membership.orgId;
  const canManage = canManageTeam(active.membership.role);

  if (!canViewTeam(active.membership.role)) {
    return (
      <div>
        <PageHeader
          title="Equipe"
          description="Quem tem acesso a esta organização e com qual papel."
        />
        <p className="text-sm text-muted">
          Seu papel não permite consultar a equipe.
        </p>
      </div>
    );
  }

  const [team, invites] = await Promise.all([
    listTeam(session.user.id, orgId),
    canManage
      ? listPendingInvitations(session.user.id, orgId)
      : Promise.resolve([]),
  ]);

  return (
    <div>
      <PageHeader
        title="Equipe"
        description="Quem tem acesso a esta organização e com qual papel. O acesso pode ser limitado por fazenda."
      />

      <div className="grid gap-5 lg:grid-cols-[1.3fr_0.7fr]">
        <Card>
          <CardHeader>
            <CardTitle>Pessoas ({team.length})</CardTitle>
            <CardDescription>
              Alterar papel e remover exigem proprietário ou administrador.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-line">
              {team.map(({ membership, user }) => {
                const isSelf = user.id === session.user.id;
                const isOwner = membership.role === "owner";

                return (
                  <li
                    key={membership.id}
                    className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {user.fullName || user.email}
                        {isSelf ? (
                          <span className="ml-2 text-xs font-normal text-muted">
                            (você)
                          </span>
                        ) : null}
                      </p>
                      <p className="truncate text-xs text-muted">{user.email}</p>
                      <div className="mt-1.5 flex items-center gap-2">
                        <RoleBadge role={membership.role} />
                        {membership.status !== "active" ? (
                          <Badge tone="danger">{membership.status}</Badge>
                        ) : null}
                      </div>
                    </div>

                    {canManage && !isSelf && !isOwner ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <form action={updateRoleAction} className="flex items-center gap-2">
                          <input
                            type="hidden"
                            name="membershipId"
                            value={membership.id}
                          />
                          <label htmlFor={`role-${membership.id}`} className="sr-only">
                            Papel de {user.fullName || user.email}
                          </label>
                          <Select
                            id={`role-${membership.id}`}
                            name="role"
                            defaultValue={membership.role}
                            className="h-9 w-40 text-xs"
                          >
                            {ASSIGNABLE_ROLES.map((role) => (
                              <option key={role} value={role}>
                                {ROLE_LABELS[role]}
                              </option>
                            ))}
                          </Select>
                          <SubmitButton size="sm" variant="secondary">
                            Salvar
                          </SubmitButton>
                        </form>
                        <form action={removeMemberAction}>
                          <input
                            type="hidden"
                            name="membershipId"
                            value={membership.id}
                          />
                          <SubmitButton
                            size="sm"
                            variant="ghost"
                            className="text-red-700 hover:bg-red-50"
                            pendingLabel="Removendo…"
                          >
                            Remover
                          </SubmitButton>
                        </form>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>

        <div className="space-y-5">
          {canManage ? (
            <Card>
              <CardHeader>
                <CardTitle>Convidar pessoa</CardTitle>
                <CardDescription>
                  Gere um link e envie por WhatsApp. Expira em 7 dias.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <InviteForm orgName={active.organization.name} />
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Convites</CardTitle>
                <CardDescription>
                  Apenas proprietários e administradores podem convidar.
                </CardDescription>
              </CardHeader>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Convites pendentes</CardTitle>
              <CardDescription>
                Links já gerados não podem ser exibidos novamente; gere outro se
                precisar.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {invites.length === 0 ? (
                <EmptyState
                  title="Nenhum convite pendente"
                  description="Convide alguém para registrar a operação no campo."
                  className="px-3 py-6"
                />
              ) : (
                <ul className="space-y-2.5">
                  {invites.map((invite) => (
                    <li
                      key={invite.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm">{invite.email}</p>
                        <p className="text-xs text-muted">
                          expira em {formatDate(invite.expiresAt)}
                        </p>
                      </div>
                      <Badge tone="accent">{ROLE_LABELS[invite.role]}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {active.membership.role !== "owner" ? (
            <Card className="border-red-200">
              <CardHeader>
                <CardTitle>Sair da organização</CardTitle>
                <CardDescription>
                  Você perde o acesso imediatamente. Seus registros continuam na
                  fazenda.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <LeaveOrgForm />
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
