"use client";

import { useActionState } from "react";
import { createFarmAction } from "@/app/actions/farm";
import { Alert } from "@/components/ui/alert";
import { Field, Input, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { EMPTY_FORM } from "@/lib/form";

export function NewFarmForm() {
  const [state, action] = useActionState(createFarmAction, EMPTY_FORM);

  return (
    <form action={action} className="space-y-4">
      <Field label="Nome da fazenda" htmlFor="name" required>
        <Input id="name" name="name" placeholder="Fazenda Boa Vista" required />
      </Field>

      <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
        <Field label="Município" htmlFor="city">
          <Input id="city" name="city" placeholder="Dourados" />
        </Field>
        <Field label="UF" htmlFor="state">
          <Input
            id="state"
            name="state"
            placeholder="MS"
            maxLength={2}
            className="uppercase"
          />
        </Field>
      </div>

      <Field
        label="Área total (ha)"
        htmlFor="totalAreaHa"
        hint="Pode preencher depois; não bloqueia o cadastro."
      >
        <Input
          id="totalAreaHa"
          name="totalAreaHa"
          inputMode="decimal"
          placeholder="820"
        />
      </Field>

      <Field label="Observações" htmlFor="notes">
        <Textarea id="notes" name="notes" placeholder="Opcional" />
      </Field>

      {state.error ? <Alert tone="error">{state.error}</Alert> : null}

      <SubmitButton pendingLabel="Criando…">Criar fazenda</SubmitButton>
    </form>
  );
}
