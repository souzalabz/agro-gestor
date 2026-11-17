"use client";

import { useActionState } from "react";
import { acceptInviteAction } from "@/app/actions/team";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/ui/submit-button";
import { EMPTY_FORM } from "@/lib/form";

export function AcceptInviteForm({ token }: { token: string }) {
  const [state, action] = useActionState(acceptInviteAction, EMPTY_FORM);

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="next" value="/painel" />

      {state.error ? <Alert tone="error">{state.error}</Alert> : null}

      <SubmitButton className="w-full" pendingLabel="Aceitando…">
        Aceitar convite
      </SubmitButton>
    </form>
  );
}
