"use client";

import { leaveOrgAction } from "@/app/actions/team";
import { SubmitButton } from "@/components/ui/submit-button";

export function LeaveOrgForm() {
  return (
    <form action={leaveOrgAction}>
      <SubmitButton variant="danger" pendingLabel="Saindo…">
        Sair da organização
      </SubmitButton>
    </form>
  );
}
