import Link from "next/link";
import { ArrowRight, MapPin, Plus } from "lucide-react";
import { NewFarmForm } from "@/components/farms/new-farm-form";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireSession } from "@/lib/auth";
import { formatArea, formatDate } from "@/lib/format";
import { canManageFarms } from "@/lib/rbac";
import { listFarms } from "@/server/queries";

export default async function FarmsPage() {
  const session = await requireSession();
  const active = session.active;
  if (!active) return null;

  const farms = await listFarms(session.user.id, active.membership.orgId);
  const canManage = canManageFarms(active.membership.role);

  return (
    <div>
      <PageHeader
        title="Fazendas"
        description="Cada fazenda tem seus talhões, pastos, rebanho e equipe. O acesso pode ser restrito por fazenda."
        action={
          canManage ? (
            <a href="#nova-fazenda" className={buttonClass({ size: "sm" })}>
              <Plus className="size-4" aria-hidden />
              Nova fazenda
            </a>
          ) : undefined
        }
      />

      {farms.length === 0 ? (
        <EmptyState
          title="Nenhuma fazenda cadastrada"
          description="Cadastre a sede para começar a organizar talhões, pastos e custos."
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {farms.map((farm) => (
            <Link
              key={farm.id}
              href={`/fazendas/${farm.id}`}
              className="group rounded-xl border border-line bg-surface p-4 transition-colors hover:border-brand-300 hover:bg-brand-50/40"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="grid size-9 place-items-center rounded-lg bg-brand-100 text-brand-800">
                    <MapPin className="size-4" aria-hidden />
                  </span>
                  <div>
                    <p className="font-medium leading-tight">{farm.name}</p>
                    <p className="text-xs text-muted">
                      {[farm.city, farm.state].filter(Boolean).join(" · ") ||
                        "Localização não informada"}
                    </p>
                  </div>
                </div>
                <ArrowRight className="size-4 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
              </div>

              <div className="mt-4 flex items-center justify-between gap-2">
                <Badge tone="neutral">{formatArea(farm.totalAreaHa)}</Badge>
                <span className="text-xs text-muted">
                  atualizada em {formatDate(farm.updatedAt)}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}

      {canManage ? (
        <Card className="mt-6" id="nova-fazenda">
          <CardHeader>
            <CardTitle>Cadastrar fazenda</CardTitle>
            <CardDescription>
              Só o nome é obrigatório. Área e localização podem entrar depois.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <NewFarmForm />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
