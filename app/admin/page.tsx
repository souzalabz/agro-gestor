import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ShieldCheck, Sprout } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input, Select } from "@/components/ui/field";
import { PageHeader, StatCard } from "@/components/page-header";
import { getSession } from "@/lib/auth";
import { formatCents } from "@/lib/finance";
import { formatDate } from "@/lib/format";
import { planStatusLabel } from "@/lib/plans";
import { isPlatformAdmin, getPlatformOverview } from "@/server/services/admin";

function statusTone(status: string): "success" | "accent" | "danger" | "neutral" {
  if (status === "active") return "success";
  if (status === "trial") return "accent";
  if (status === "past_due" || status === "suspended" || status === "canceled") {
    return "danger";
  }
  return "neutral";
}

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login?next=/admin");

  const admin = await isPlatformAdmin(session.user.id);
  if (!admin) notFound();

  const params = await searchParams;
  const query = (params.q ?? "").trim().toLowerCase();
  const status = params.status ?? "all";
  const overview = await getPlatformOverview();

  const filtered = overview.organizations.filter((org) => {
    if (status !== "all" && org.status !== status) return false;
    if (!query) return true;
    return `${org.name} ${org.slug}`.toLowerCase().includes(query);
  });

  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-4">
        <Link href="/painel" className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-lg bg-brand-700 text-white">
            <Sprout className="size-5" aria-hidden />
          </span>
          <span className="text-sm font-semibold tracking-tight">AgroGestor</span>
        </Link>
        <div className="flex items-center gap-2">
          <Badge tone="brand">
            <ShieldCheck className="mr-1 size-3.5" aria-hidden />
            Admin interno
          </Badge>
          <Link href="/painel" className={buttonClass({ variant: "ghost", size: "sm" })}>
            Voltar ao app
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-5 pb-12">
        <PageHeader
          title="Painel administrativo"
          description="Visão cross-organization de contas, uso e faturamento. Somente leitura."
        />

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Organizações"
            value={String(overview.totals.organizations)}
            hint={`${overview.totals.active} ativas · ${overview.totals.trial} em avaliação`}
          />
          <StatCard
            label="MRR estimado"
            value={formatCents(overview.totals.mrrCents)}
            hint="planos ativos, anual rateado"
          />
          <StatCard
            label="Faturas em aberto"
            value={formatCents(overview.openInvoices.amountCents)}
            hint={`${overview.openInvoices.count} fatura(s)`}
          />
          <StatCard
            label="Operação"
            value={`${overview.totals.farms} / ${overview.totals.users}`}
            hint={`fazendas / usuários · ${overview.totals.animals} animais`}
          />
        </div>

        <Card className="mt-6">
          <CardHeader>
            <CardTitle>Organizações</CardTitle>
            <CardDescription>
              {filtered.length} conta(s) no filtro. Dados de uso atualizados na
              leitura.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form className="flex flex-wrap items-end gap-3" method="get">
              <div className="min-w-48 flex-1">
                <label htmlFor="q" className="text-xs font-medium text-muted">
                  Buscar
                </label>
                <Input
                  id="q"
                  name="q"
                  defaultValue={params.q ?? ""}
                  placeholder="Nome ou identificador"
                  className="mt-1"
                />
              </div>
              <div>
                <label
                  htmlFor="status"
                  className="text-xs font-medium text-muted"
                >
                  Situação
                </label>
                <Select
                  id="status"
                  name="status"
                  defaultValue={status}
                  className="mt-1 w-40"
                >
                  <option value="all">Todas</option>
                  <option value="trial">Avaliação</option>
                  <option value="active">Ativa</option>
                  <option value="past_due">Em atraso</option>
                  <option value="suspended">Suspensa</option>
                  <option value="canceled">Cancelada</option>
                </Select>
              </div>
              <button
                type="submit"
                className="inline-flex h-11 items-center rounded-lg bg-brand-700 px-4 text-sm font-medium text-white hover:bg-brand-800"
              >
                Filtrar
              </button>
            </form>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                    <th className="py-2 pr-3 font-medium">Organização</th>
                    <th className="py-2 pr-3 font-medium">Plano</th>
                    <th className="py-2 pr-3 font-medium">Situação</th>
                    <th className="py-2 pr-3 font-medium">Uso</th>
                    <th className="py-2 pr-3 font-medium">MRR</th>
                    <th className="py-2 font-medium">Criada / avaliação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filtered.map((org) => (
                    <tr key={org.id}>
                      <td className="py-3 pr-3">
                        <p className="font-medium">{org.name}</p>
                        <p className="text-xs text-muted">{org.slug}</p>
                      </td>
                      <td className="py-3 pr-3">
                        <p>{org.planName}</p>
                        <p className="text-xs text-muted">
                          {org.billingCycle === "year" ? "anual" : "mensal"} ·{" "}
                          {formatCents(
                            org.billingCycle === "year"
                              ? org.annualPriceCents
                              : org.priceCents,
                          )}
                        </p>
                      </td>
                      <td className="py-3 pr-3">
                        <Badge tone={statusTone(org.status)}>
                          {planStatusLabel(org.status)}
                        </Badge>
                      </td>
                      <td className="py-3 pr-3 text-xs text-muted">
                        {org.farms} fazenda(s) · {org.users} usuário(s) ·{" "}
                        {org.animals} animal(is)
                      </td>
                      <td className="py-3 pr-3 tabular-nums">
                        {formatCents(org.mrrCents)}
                      </td>
                      <td className="py-3 text-xs text-muted">
                        {formatDate(org.createdAt)}
                        {org.trialEndsAt
                          ? ` · trial até ${formatDate(org.trialEndsAt)}`
                          : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {filtered.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">
                Nenhuma organização encontrada no filtro.
              </p>
            ) : null}
          </CardContent>
        </Card>

        <p className="mt-5 text-xs text-muted">
          Painel interno protegido por `is_platform_admin`. Nenhuma ação altera
          dados de clientes por aqui.
        </p>
      </main>
    </div>
  );
}
