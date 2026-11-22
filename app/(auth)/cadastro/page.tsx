import type { Metadata } from "next";
import { Alert } from "@/components/ui/alert";
import { SignupForm } from "@/components/auth/signup-form";
import { safeNextPath } from "@/lib/safe-redirect";
import { getInvitationPreview } from "@/server/services/team";

export const metadata: Metadata = { title: "Criar conta — AgroGestor" };

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; convite?: string }>;
}) {
  const params = await searchParams;
  const next = params.next ? safeNextPath(params.next, "") : "";

  const preview = params.convite
    ? await getInvitationPreview(params.convite)
    : null;
  const inviteValid =
    preview !== null && preview.status === "pending" && !preview.expired;

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">
        {inviteValid ? "Aceitar convite" : "Criar conta"}
      </h1>
      <p className="mt-1 mb-6 text-sm text-muted">
        {inviteValid
          ? "Crie sua senha para entrar na equipe. Nenhuma organização nova será criada."
          : "Crie a conta da sua fazenda. Você entra como proprietário e pode convidar a equipe depois."}
      </p>

      {params.convite && !inviteValid ? (
        <div className="mb-4">
          <Alert tone="error">
            Este convite é inválido, expirou ou já foi utilizado. Você pode criar
            uma conta normal, mas precisará de um novo convite para entrar na
            equipe.
          </Alert>
        </div>
      ) : null}

      <SignupForm
        next={next || undefined}
        inviteToken={inviteValid ? params.convite : undefined}
        inviteOrgName={inviteValid ? preview.orgName : undefined}
      />
    </div>
  );
}
