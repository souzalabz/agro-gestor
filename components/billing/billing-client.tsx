"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Alert } from "@/components/ui/alert";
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
import {
  changePlanAction,
  createInvoiceAction,
  payInvoiceAction,
} from "@/app/actions/billing";
import { EMPTY_FORM } from "@/lib/form";
import { formatCents, formatDueDate } from "@/lib/finance";
import { formatDate } from "@/lib/format";
import {
  annualSavingsCents,
  cyclePriceCents,
  recommendPlan,
} from "@/lib/plan-recommendation";
import {
  planModulesLabel,
  planStatusLabel,
  usagePercent,
  type PlanLimits,
} from "@/lib/plans";
import type {
  BillingInvoiceView,
  BillingOverview,
  BillingPlan,
} from "@/server/services/billing";

function statusTone(
  status: string,
): "success" | "accent" | "danger" | "neutral" {
  if (status === "active") return "success";
  if (status === "trial") return "accent";
  if (status === "past_due" || status === "suspended" || status === "canceled") {
    return "danger";
  }
  return "neutral";
}

function intervalLabel(interval: string): string {
  return interval === "year" ? "por ano" : "por mês";
}

function limitLabel(limits: PlanLimits): string {
  const parts: string[] = [];
  if (limits.farms !== undefined) {
    parts.push(`${limits.farms} fazenda${limits.farms === 1 ? "" : "s"}`);
  }
  if (limits.users !== undefined) {
    parts.push(`${limits.users} usuário${limits.users === 1 ? "" : "s"}`);
  }
  if (limits.animals !== undefined) {
    parts.push(
      `${limits.animals.toLocaleString("pt-BR")} animal(is)`,
    );
  }
  return parts.join(" · ");
}

export function BillingClient({
  overview,
  canManage,
}: {
  overview: BillingOverview;
  canManage: boolean;
}) {
  const [changeState, changeAction, changePending] = useActionState(
    changePlanAction,
    EMPTY_FORM,
  );
  const [invoiceState, invoiceAction, invoicePending] = useActionState(
    createInvoiceAction,
    EMPTY_FORM,
  );
  const [payState, payAction, payPending] = useActionState(
    payInvoiceAction,
    EMPTY_FORM,
  );

  const [cycle, setCycle] = useState<"month" | "year">(
    overview.organization.billingCycle === "year" ? "year" : "month",
  );

  const currentPlan = overview.plans.find(
    (plan) => plan.code === overview.organization.planCode,
  );
  const currentCycle: "month" | "year" =
    overview.organization.billingCycle === "year" ? "year" : "month";
  const recommendation = recommendPlan(
    overview.plans.map((plan) => ({
      code: plan.code,
      name: plan.name,
      priceCents: plan.priceCents,
      annualPriceCents: plan.annualPriceCents,
      sortOrder: plan.sortOrder,
      limits: plan.limits,
    })),
    overview.usage,
  );

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Assinatura atual</CardTitle>
              <CardDescription>
                {overview.organization.name} ·{" "}
                {overview.organization.billingEmail ?? "sem e-mail de cobrança"}
              </CardDescription>
            </div>
            <Badge tone={statusTone(overview.organization.status)}>
              {planStatusLabel(overview.organization.status)}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-2xl font-semibold">
                {currentPlan?.name ?? overview.organization.planCode}
              </p>
              <p className="text-sm text-muted">
                {currentPlan
                  ? `${formatCents(
                      cyclePriceCents(currentPlan, currentCycle),
                    )} ${intervalLabel(currentCycle === "year" ? "year" : "month")}`
                  : "Plano sem preço cadastrado"}
              </p>
            </div>
            {overview.organization.trialEndsAt ? (
              <p className="text-sm text-muted">
                Avaliação até{" "}
                {formatDate(overview.organization.trialEndsAt)}
              </p>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <UsageBar
              label="Fazendas"
              used={overview.usage.farms}
              limit={currentPlan?.limits.farms}
            />
            <UsageBar
              label="Usuários"
              used={overview.usage.users}
              limit={currentPlan?.limits.users}
            />
            <UsageBar
              label="Animais"
              used={overview.usage.animals}
              limit={currentPlan?.limits.animals}
            />
          </div>

          <p className="text-xs text-muted">
            Limites do plano atual. O bloqueio automático de cadastro entra na
            próxima fatia; hoje a tela mostra o uso para decisão.
          </p>
        </CardContent>
      </Card>

      {changeState.error ? <Alert tone="error">{changeState.error}</Alert> : null}
      {changeState.message ? (
        <Alert tone="success">{changeState.message}</Alert>
      ) : null}

      <div>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Planos</h2>
            <p className="text-sm text-muted">
              Preço mensal ou anual. A cobrança é manual até a integração com o
              gateway.
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant={cycle === "month" ? "primary" : "secondary"}
              onClick={() => setCycle("month")}
            >
              Mensal
            </Button>
            <Button
              type="button"
              size="sm"
              variant={cycle === "year" ? "primary" : "secondary"}
              onClick={() => setCycle("year")}
            >
              Anual · 2 meses grátis
            </Button>
          </div>
        </div>

        {recommendation ? (
          <Alert
            tone={
              recommendation.plan.code === overview.organization.planCode
                ? "success"
                : "info"
            }
          >
            <strong>
              Plano recomendado: {recommendation.plan.name}.
            </strong>{" "}
            {recommendation.reason}
          </Alert>
        ) : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {overview.plans.map((plan) => (
          <PlanCard
            key={plan.code}
            plan={plan}
            cycle={cycle}
            current={plan.code === overview.organization.planCode}
            canManage={canManage}
            pending={changePending}
            action={changeAction}
          />
        ))}
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Faturas</CardTitle>
              <CardDescription>
                Emissão e baixa manual por Pix, boleto ou transferência.
              </CardDescription>
            </div>
            {canManage ? (
              <form action={invoiceAction}>
                <Button type="submit" size="sm" disabled={invoicePending}>
                  {invoicePending ? "Gerando…" : "Gerar fatura do mês"}
                </Button>
              </form>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {invoiceState.error ? (
            <Alert tone="error">{invoiceState.error}</Alert>
          ) : null}
          {invoiceState.message ? (
            <Alert tone="success">{invoiceState.message}</Alert>
          ) : null}
          {payState.error ? <Alert tone="error">{payState.error}</Alert> : null}
          {payState.message ? (
            <Alert tone="success">{payState.message}</Alert>
          ) : null}

          {overview.invoices.length === 0 ? (
            <EmptyState
              title="Nenhuma fatura emitida"
              description="Gere a fatura do mês para acompanhar o pagamento manual."
              className="px-3 py-8"
            />
          ) : (
            <ul className="divide-y divide-line">
              {overview.invoices.map((invoice) => (
                <InvoiceRow
                  key={invoice.id}
                  invoice={invoice}
                  canManage={canManage}
                  pending={payPending}
                  action={payAction}
                />
              ))}
            </ul>
          )}

          <p className="text-xs text-muted">
            O gateway (Stripe) e a cobrança recorrente automática entram no
            próximo passo do R5. Esta tela registra a fatura e a baixa para o
            financeiro acompanhar.
          </p>
        </CardContent>
      </Card>

      <p className="text-sm text-muted">
        Precisa atualizar o e-mail de cobrança?{" "}
        <Link
          href="/configuracoes"
          className="font-medium text-brand-700 hover:text-brand-800"
        >
          Abra Configurações
        </Link>
        .
      </p>
    </div>
  );
}

function PlanCard({
  plan,
  cycle,
  current,
  canManage,
  pending,
  action,
}: {
  plan: BillingPlan;
  cycle: "month" | "year";
  current: boolean;
  canManage: boolean;
  pending: boolean;
  action: (formData: FormData) => void;
}) {
  const price = cyclePriceCents(plan, cycle);
  const savings = annualSavingsCents(plan);

  return (
    <Card className={current ? "ring-2 ring-brand-500" : undefined}>
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle>{plan.name}</CardTitle>
            <CardDescription>{limitLabel(plan.limits)}</CardDescription>
          </div>
          <div className="flex flex-col items-end gap-1">
            {current ? <Badge tone="brand">Atual</Badge> : null}
            {plan.recommended ? <Badge tone="accent">Recomendado</Badge> : null}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-xl font-semibold tabular-nums">
          {formatCents(price)}
          <span className="ml-1 text-xs font-normal text-muted">
            {cycle === "year" ? "por ano" : "por mês"}
          </span>
        </p>
        {cycle === "year" && savings > 0 ? (
          <p className="text-xs text-emerald-700">
            Economize {formatCents(savings)} no ano.
          </p>
        ) : null}
        <p className="text-xs text-muted">{plan.tagline}</p>
        <p className="text-xs text-muted">{planModulesLabel(plan.limits.modules)}</p>

        {plan.features.length > 0 ? (
          <ul className="space-y-1 text-xs text-muted">
            {plan.features.map((feature) => (
              <li key={feature}>· {feature}</li>
            ))}
          </ul>
        ) : null}

        {canManage && !current ? (
          <form action={action}>
            <input type="hidden" name="planCode" value={plan.code} />
            <input type="hidden" name="cycle" value={cycle} />
            <Button type="submit" variant="secondary" disabled={pending}>
              {pending
                ? "Alterando…"
                : `Mudar para ${plan.name} ${
                    cycle === "year" ? "anual" : "mensal"
                  }`}
            </Button>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}

function UsageBar({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit?: number;
}) {
  const percent = usagePercent(used, limit);
  const over = limit !== undefined && used > limit;

  return (
    <div>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium">{label}</span>
        <span className={over ? "text-red-700" : "text-muted"}>
          {used.toLocaleString("pt-BR")}
          {limit !== undefined ? ` / ${limit.toLocaleString("pt-BR")}` : ""}
        </span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-canvas">
        <div
          className={`h-full rounded-full ${
            over ? "bg-red-500" : "bg-brand-500"
          }`}
          style={{ width: `${percent ?? 0}%` }}
        />
      </div>
    </div>
  );
}

function InvoiceRow({
  invoice,
  canManage,
  pending,
  action,
}: {
  invoice: BillingInvoiceView;
  canManage: boolean;
  pending: boolean;
  action: (formData: FormData) => void;
}) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <p className="text-sm font-medium">
          {invoice.planName} · {formatCents(invoice.amountCents)}
        </p>
        <p className="mt-0.5 text-xs text-muted">
          {invoice.billingCycle === "year" ? "Anual" : "Mensal"} · período{" "}
          {formatDueDate(invoice.periodStart)} a{" "}
          {formatDueDate(invoice.periodEnd)} · vence{" "}
          {formatDueDate(invoice.dueDate)}
          {invoice.paidAt ? ` · paga em ${formatDate(invoice.paidAt)}` : ""}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Badge
          tone={
            invoice.status === "paid"
              ? "success"
              : invoice.status === "void"
                ? "neutral"
                : "accent"
          }
        >
          {invoice.status === "paid"
            ? "Paga"
            : invoice.status === "void"
              ? "Cancelada"
              : "Em aberto"}
        </Badge>
        {canManage && invoice.status === "open" ? (
          <form action={action}>
            <input type="hidden" name="invoiceId" value={invoice.id} />
            <Button type="submit" size="sm" variant="secondary" disabled={pending}>
              {pending ? "Baixando…" : "Marcar paga"}
            </Button>
          </form>
        ) : null}
      </div>
    </li>
  );
}
