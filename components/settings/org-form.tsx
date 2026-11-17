"use client";

import { useActionState } from "react";
import { updateOrgAction } from "@/app/actions/org";
import { Alert } from "@/components/ui/alert";
import { Field, Input } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { EMPTY_FORM } from "@/lib/form";

export function OrgForm({
  name,
  billingEmail,
}: {
  name: string;
  billingEmail: string | null;
}) {
  const [state, action] = useActionState(updateOrgAction, EMPTY_FORM);

  return (
    <form action={action} className="space-y-4">
      <Field label="Nome da organização" htmlFor="name" required>
        <Input id="name" name="name" defaultValue={name} required />
      </Field>

      <Field
        label="E-mail de cobrança"
        htmlFor="billingEmail"
        hint="Usado para faturas quando o plano comercial entrar."
      >
        <Input
          id="billingEmail"
          name="billingEmail"
          type="email"
          defaultValue={billingEmail ?? ""}
          placeholder="financeiro@fazenda.com.br"
        />
      </Field>

      {state.error ? <Alert tone="error">{state.error}</Alert> : null}
      {state.message ? <Alert tone="success">{state.message}</Alert> : null}

      <SubmitButton pendingLabel="Salvando…">Salvar organização</SubmitButton>
    </form>
  );
}
