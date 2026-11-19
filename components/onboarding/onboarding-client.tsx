"use client";

import { useActionState } from "react";
import Link from "next/link";
import { CheckCircle2, Circle } from "lucide-react";
import { completeOnboardingAction } from "@/app/actions/onboarding";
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
import { EMPTY_FORM } from "@/lib/form";
import { formatDate } from "@/lib/format";
import type { OnboardingState } from "@/server/services/onboarding";

export function OnboardingClient({
  state,
  canManage,
  trialEndsAt,
}: {
  state: OnboardingState;
  canManage: boolean;
  trialEndsAt: string | null;
}) {
  const [actionState, action, pending] = useActionState(
    completeOnboardingAction,
    EMPTY_FORM,
  );

  const completed = Boolean(state.completedAt);

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>
                {completed ? "Configuração concluída" : "Seu progresso"}
              </CardTitle>
              <CardDescription>
                {completed
                  ? `Concluída em ${formatDate(state.completedAt)}.`
                  : "Dois passos obrigatórios e um recomendado para começar bem."}
              </CardDescription>
            </div>
            <Badge tone={completed ? "success" : "accent"}>
              {completed ? "Pronto" : `${state.progress}%`}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="h-2 overflow-hidden rounded-full bg-canvas">
            <div
              className="h-full rounded-full bg-brand-600 transition-all"
              style={{ width: `${completed ? 100 : state.progress}%` }}
            />
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <MiniStat
              label="Fazendas com área"
              value={`${state.counts.farmsWithArea}/${state.counts.farms}`}
            />
            <MiniStat label="Talhões" value={String(state.counts.fields)} />
            <MiniStat label="Animais" value={String(state.counts.animals)} />
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader>
            <CardTitle>Passos</CardTitle>
            <CardDescription>
              Cada passo leva direto à tela que resolve.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-line">
              {state.steps.map((step) => (
                <li
                  key={step.key}
                  className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 gap-3">
                    {step.done ? (
                      <CheckCircle2
                        className="mt-0.5 size-5 shrink-0 text-brand-600"
                        aria-hidden
                      />
                    ) : (
                      <Circle
                        className="mt-0.5 size-5 shrink-0 text-line"
                        aria-hidden
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {step.title}
                        {!step.required ? (
                          <span className="ml-2 text-xs text-muted">
                            opcional
                          </span>
                        ) : null}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {step.description}
                      </p>
                    </div>
                  </div>
                  <div className="shrink-0">
                    {step.done ? (
                      <Badge tone="success">Concluído</Badge>
                    ) : (
                      <Link
                        href={step.href}
                        className="inline-flex h-9 items-center rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink hover:bg-canvas"
                      >
                        {step.cta}
                      </Link>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Traga o histórico</CardTitle>
              <CardDescription>
                Já tem planilha? Importe talhões, animais ou estoque.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted">
                A importação é opcional e valida linha a linha antes de salvar.
              </p>
              <Link
                href="/importar"
                className="text-sm font-medium text-brand-700 hover:text-brand-800"
              >
                Importar planilha
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Plano</CardTitle>
              <CardDescription>
                {trialEndsAt
                  ? `Avaliação até ${formatDate(trialEndsAt)}.`
                  : "Sua assinatura está ativa."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Link
                href="/plano"
                className="text-sm font-medium text-brand-700 hover:text-brand-800"
              >
                Ver plano, uso e faturas
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>

      {actionState.error ? <Alert tone="error">{actionState.error}</Alert> : null}
      {actionState.message ? (
        <Alert tone="success">{actionState.message}</Alert>
      ) : null}

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-5">
          <div>
            <p className="text-sm font-medium">
              {completed
                ? "Tudo pronto para usar no campo."
                : state.requiredDone
                  ? "Os passos obrigatórios estão concluídos."
                  : "Conclua os passos obrigatórios para encerrar."}
            </p>
            <p className="text-xs text-muted">
              {completed
                ? "Você pode voltar a esta página pelos primeiros passos."
                : "Você pode continuar usando o sistema mesmo sem concluir agora."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/painel"
              className="inline-flex h-10 items-center rounded-lg border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-canvas"
            >
              Ir ao painel
            </Link>
            {!completed && canManage ? (
              <form action={action}>
                <Button
                  type="submit"
                  disabled={pending || !state.requiredDone}
                >
                  {pending ? "Concluindo…" : "Concluir configuração"}
                </Button>
              </form>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2">
      <p className="text-xs text-muted">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}
