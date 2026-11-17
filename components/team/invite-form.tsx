"use client";

import { useActionState } from "react";
import { inviteAction } from "@/app/actions/team";
import { Alert } from "@/components/ui/alert";
import { CopyButton } from "@/components/ui/copy-button";
import { Field, Input, Select } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { EMPTY_FORM } from "@/lib/form";
import { ASSIGNABLE_ROLES, ROLE_LABELS } from "@/lib/rbac";

export function InviteForm() {
  const [state, action] = useActionState(inviteAction, EMPTY_FORM);

  return (
    <form action={action} className="space-y-4">
      <Field label="E-mail da pessoa" htmlFor="email" required>
        <Input
          id="email"
          name="email"
          type="email"
          placeholder="pessoa@fazenda.com.br"
          required
        />
      </Field>

      <Field
        label="Papel"
        htmlFor="role"
        hint="Você pode mudar depois. O acesso vale para todas as fazendas da organização."
        required
      >
        <Select id="role" name="role" defaultValue="manager">
          {ASSIGNABLE_ROLES.map((role) => (
            <option key={role} value={role}>
              {ROLE_LABELS[role]}
            </option>
          ))}
        </Select>
      </Field>

      {state.error ? <Alert tone="error">{state.error}</Alert> : null}
      {state.message ? <Alert tone="success">{state.message}</Alert> : null}

      {state.link ? (
        <div className="space-y-2 rounded-lg border border-line bg-canvas p-3">
          <p className="text-xs font-medium text-muted">Link do convite</p>
          <Input readOnly value={state.link} className="font-mono text-xs" />
          <CopyButton value={state.link} />
          <p className="text-xs text-muted">
            O link expira em 7 dias e só funciona para o e-mail convidado.
          </p>
        </div>
      ) : null}

      <SubmitButton pendingLabel="Gerando convite…">
        Gerar convite
      </SubmitButton>
    </form>
  );
}
