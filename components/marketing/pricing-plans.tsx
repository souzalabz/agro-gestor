"use client";

import { useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatCents } from "@/lib/finance";
import {
  annualSavingsCents,
  cyclePriceCents,
} from "@/lib/plan-recommendation";
import { planModulesLabel } from "@/lib/plans";
import type { PublicPlan } from "@/server/services/public-plans";

function limitSummary(plan: PublicPlan): string {
  const parts: string[] = [];
  if (plan.limits.farms !== undefined) {
    parts.push(`${plan.limits.farms} fazenda${plan.limits.farms === 1 ? "" : "s"}`);
  }
  if (plan.limits.users !== undefined) {
    parts.push(`${plan.limits.users} usuário${plan.limits.users === 1 ? "" : "s"}`);
  }
  if (plan.limits.animals !== undefined) {
    parts.push(`${plan.limits.animals.toLocaleString("pt-BR")} animais`);
  }
  return parts.join(" · ");
}

export function PricingPlans({ plans }: { plans: PublicPlan[] }) {
  const [cycle, setCycle] = useState<"month" | "year">("month");

  return (
    <div>
      <div className="mx-auto flex w-fit rounded-full border border-line bg-surface p-1">
        <button
          type="button"
          onClick={() => setCycle("month")}
          className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
            cycle === "month"
              ? "bg-brand-700 text-white"
              : "text-muted hover:text-ink"
          }`}
        >
          Mensal
        </button>
        <button
          type="button"
          onClick={() => setCycle("year")}
          className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
            cycle === "year"
              ? "bg-brand-700 text-white"
              : "text-muted hover:text-ink"
          }`}
        >
          Anual · 2 meses grátis
        </button>
      </div>

      <div className="mt-8 grid gap-5 lg:grid-cols-3">
        {plans.map((plan) => {
          const price = cyclePriceCents(plan, cycle);
          const savings = annualSavingsCents(plan);
          const isTrial = plan.priceCents === 0;

          return (
            <div
              key={plan.code}
              className={`relative flex flex-col rounded-2xl border bg-surface p-6 ${
                plan.recommended
                  ? "border-brand-600 shadow-lg shadow-brand-900/10"
                  : "border-line"
              }`}
            >
              {plan.recommended ? (
                <Badge tone="brand" className="absolute -top-3 left-6">
                  Mais escolhido
                </Badge>
              ) : null}

              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold">{plan.name}</h2>
                  <p className="mt-1 text-xs text-muted">{plan.tagline}</p>
                </div>
                {plan.recommended ? (
                  <Badge tone="accent">Recomendado</Badge>
                ) : null}
              </div>

              <div className="mt-5">
                <p className="text-3xl font-semibold tracking-tight tabular-nums">
                  {formatCents(price)}
                  <span className="ml-1 text-sm font-normal text-muted">
                    {isTrial ? "por 14 dias" : cycle === "year" ? "/ano" : "/mês"}
                  </span>
                </p>
                {cycle === "year" && savings > 0 ? (
                  <p className="mt-1 text-xs text-emerald-700">
                    Economize {formatCents(savings)} em relação ao mensal.
                  </p>
                ) : null}
                {isTrial ? (
                  <p className="mt-1 text-xs text-muted">
                    Sem cartão. Cancele quando quiser.
                  </p>
                ) : null}
              </div>

              <p className="mt-4 text-sm text-muted">{plan.description}</p>
              <p className="mt-3 text-xs font-medium text-muted">
                {limitSummary(plan)}
              </p>
              <p className="mt-1 text-[11px] text-muted">
                {planModulesLabel(plan.limits.modules)}
              </p>

              <ul className="mt-4 flex-1 space-y-2 text-sm">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2">
                    <Check
                      className="mt-0.5 size-4 shrink-0 text-brand-600"
                      aria-hidden
                    />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              <Link
                href={isTrial ? "/cadastro" : `/cadastro?plano=${plan.code}`}
                className="mt-6 inline-flex h-11 items-center justify-center rounded-lg bg-brand-700 px-4 text-sm font-medium text-white hover:bg-brand-800"
              >
                {isTrial ? "Começar avaliação" : `Assinar ${plan.name}`}
              </Link>
            </div>
          );
        })}
      </div>

      <p className="mt-5 text-center text-xs text-muted">
        Preços em reais. No plano anual, o valor é cobrado uma vez por ano.
        Impostos conforme a legislação.
      </p>
    </div>
  );
}
