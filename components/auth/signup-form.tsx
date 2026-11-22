"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signupAction } from "@/app/actions/auth";
import { Alert } from "@/components/ui/alert";
import { Field, Input } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { EMPTY_FORM } from "@/lib/form";

export function SignupForm({
  next,
  inviteToken,
  inviteOrgName,
}: {
  next?: string;
  inviteToken?: string;
  inviteOrgName?: string;
}) {
  const [state, action] = useActionState(signupAction, EMPTY_FORM);

  return (
    <form action={action} className="space-y-4">
      {next ? <input type="hidden" name="next" value={next} /> : null}
      {inviteToken ? (
        <input type="hidden" name="inviteToken" value={inviteToken} />
      ) : null}

      {inviteToken ? (
        <Alert tone="info">
          Você está criando a conta para entrar em{" "}
          <strong>{inviteOrgName ?? "uma organização"}</strong>. O convite será
          aceito automaticamente e o acesso vale para todas as fazendas.
        </Alert>
      ) : null}

      <Field label="Seu nome" htmlFor="fullName" required>
        <Input
          id="fullName"
          name="fullName"
          autoComplete="name"
          placeholder="Maria Silva"
          required
        />
      </Field>

      {inviteToken ? null : (
        <Field
          label="Nome da fazenda ou empresa"
          htmlFor="orgName"
          hint="É o nome da conta que sua equipe vai acessar."
          required
        >
          <Input
            id="orgName"
            name="orgName"
            placeholder="Fazenda Boa Vista"
            required
          />
        </Field>
      )}

      <Field label="E-mail" htmlFor="email" required>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="voce@fazenda.com.br"
          required
        />
      </Field>

      <Field
        label="Senha"
        htmlFor="password"
        hint="Pelo menos 10 caracteres."
        required
      >
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={10}
          required
        />
      </Field>

      {state.error ? <Alert tone="error">{state.error}</Alert> : null}

      <SubmitButton className="w-full" pendingLabel="Criando conta…">
        Criar conta
      </SubmitButton>

      <p className="text-center text-sm text-muted">
        Já tem conta?{" "}
        <Link
          href={
            inviteToken
              ? `/login?next=${encodeURIComponent(`/convite/${inviteToken}`)}`
              : next
                ? `/login?next=${encodeURIComponent(next)}`
                : "/login"
          }
          className="font-medium text-brand-700 hover:underline"
        >
          Entrar
        </Link>
      </p>
    </form>
  );
}
