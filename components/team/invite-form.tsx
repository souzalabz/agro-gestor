"use client";

import { useActionState, useState } from "react";
import { inviteAction } from "@/app/actions/team";
import { Alert } from "@/components/ui/alert";
import { CopyButton } from "@/components/ui/copy-button";
import { Field, Input, Select } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { EMPTY_FORM } from "@/lib/form";
import { ASSIGNABLE_ROLES, ROLE_LABELS } from "@/lib/rbac";
import {
  inviteWhatsAppMessage,
  whatsappLink,
} from "@/lib/whatsapp";

export function InviteForm({ orgName }: { orgName: string }) {
  const [state, action] = useActionState(inviteAction, EMPTY_FORM);
  const [phone, setPhone] = useState("");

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

      <Field
        label="WhatsApp da pessoa"
        htmlFor="inviteWhatsapp"
        hint="Opcional. Usado só para abrir a conversa com a mensagem pronta."
      >
        <Input
          id="inviteWhatsapp"
          inputMode="tel"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          placeholder="(67) 99999-0000"
        />
      </Field>

      {state.error ? <Alert tone="error">{state.error}</Alert> : null}
      {state.message ? <Alert tone="success">{state.message}</Alert> : null}

      {state.link ? (
        <div className="space-y-2 rounded-lg border border-line bg-canvas p-3">
          <p className="text-xs font-medium text-muted">Link do convite</p>
          <Input readOnly value={state.link} className="font-mono text-xs" />
          <div className="flex flex-wrap gap-2">
            <CopyButton value={state.link} />
            <a
              href={whatsappLink(
                phone,
                inviteWhatsAppMessage(orgName, state.link),
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center rounded-lg bg-brand-700 px-3 text-sm font-medium text-white hover:bg-brand-800"
            >
              Enviar no WhatsApp
            </a>
          </div>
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
