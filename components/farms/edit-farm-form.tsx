"use client";

import { useActionState } from "react";
import { updateFarmAction } from "@/app/actions/farm";
import { Alert } from "@/components/ui/alert";
import { Field, Input, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { EMPTY_FORM } from "@/lib/form";

export function EditFarmForm({
  farmId,
  rowVersion,
  name,
  city,
  state,
  areaHa,
  notes,
}: {
  farmId: string;
  rowVersion: number;
  name: string;
  city: string | null;
  state: string | null;
  areaHa: string | null;
  notes: string | null;
}) {
  const [formState, action] = useActionState(updateFarmAction, EMPTY_FORM);

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="farmId" value={farmId} />
      <input type="hidden" name="rowVersion" value={rowVersion} />

      <Field label="Nome da fazenda" htmlFor="name" required>
        <Input id="name" name="name" defaultValue={name} required />
      </Field>

      <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
        <Field label="Município" htmlFor="city">
          <Input id="city" name="city" defaultValue={city ?? ""} />
        </Field>
        <Field label="UF" htmlFor="state">
          <Input
            id="state"
            name="state"
            defaultValue={state ?? ""}
            maxLength={2}
            className="uppercase"
          />
        </Field>
      </div>

      <Field label="Área total (ha)" htmlFor="totalAreaHa">
        <Input
          id="totalAreaHa"
          name="totalAreaHa"
          defaultValue={areaHa ?? ""}
          inputMode="decimal"
        />
      </Field>

      <Field label="Observações" htmlFor="notes">
        <Textarea id="notes" name="notes" defaultValue={notes ?? ""} />
      </Field>

      {formState.error ? <Alert tone="error">{formState.error}</Alert> : null}
      {formState.message ? (
        <Alert tone="success">{formState.message}</Alert>
      ) : null}

      <SubmitButton pendingLabel="Salvando…">Salvar alterações</SubmitButton>
    </form>
  );
}
