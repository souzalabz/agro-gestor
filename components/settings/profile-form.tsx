"use client";

import { useActionState } from "react";
import { updateProfileAction } from "@/app/actions/org";
import { Alert } from "@/components/ui/alert";
import { Field, Input } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { EMPTY_FORM } from "@/lib/form";

export function ProfileForm({
  fullName,
  phone,
  email,
}: {
  fullName: string;
  phone: string | null;
  email: string;
}) {
  const [state, action] = useActionState(updateProfileAction, EMPTY_FORM);

  return (
    <form action={action} className="space-y-4">
      <Field label="Nome" htmlFor="fullName" required>
        <Input id="fullName" name="fullName" defaultValue={fullName} required />
      </Field>

      <Field label="Telefone" htmlFor="phone">
        <Input
          id="phone"
          name="phone"
          defaultValue={phone ?? ""}
          placeholder="(67) 99999-0000"
          inputMode="tel"
        />
      </Field>

      <Field label="E-mail" htmlFor="email" hint="O e-mail de login não pode ser alterado aqui.">
        <Input id="email" name="email" defaultValue={email} disabled />
      </Field>

      {state.error ? <Alert tone="error">{state.error}</Alert> : null}
      {state.message ? <Alert tone="success">{state.message}</Alert> : null}

      <SubmitButton pendingLabel="Salvando…">Salvar perfil</SubmitButton>
    </form>
  );
}
