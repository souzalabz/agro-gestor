import Link from "next/link";
import { redirect } from "next/navigation";
import { Sprout } from "lucide-react";
import { logoutAction } from "@/app/actions/auth";
import { AcceptInviteForm } from "@/components/team/accept-invite-form";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { getSession } from "@/lib/auth";
import { ROLE_LABELS } from "@/lib/rbac";
import { getInvitationPreview } from "@/server/services/team";

export default async function InvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const preview = await getInvitationPreview(token);
  const session = await getSession();
  const next = `/convite/${token}`;

  if (session?.active && preview && session.user.email.toLowerCase() === preview.email.toLowerCase() && preview.status === "pending" && !preview.expired) {
    // fluxo principal abaixo
  } else if (session && preview && session.user.email.toLowerCase() === preview.email.toLowerCase() && preview.status === "accepted") {
    redirect("/painel");
  }

  return (
    <div className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-6 flex items-center justify-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-lg bg-brand-700 text-white">
            <Sprout className="size-5" aria-hidden />
          </span>
          <span className="text-sm font-semibold tracking-tight">AgroGestor</span>
        </Link>

        <div className="rounded-xl border border-line bg-surface p-6 shadow-sm">
          <h1 className="text-xl font-semibold tracking-tight">
            Convite para a equipe
          </h1>

          {!preview ? (
            <div className="mt-4 space-y-4">
              <Alert tone="error">
                Convite não encontrado. Peça um novo link ao administrador.
              </Alert>
              <Link href="/" className={buttonClass({ variant: "secondary", className: "w-full" })}>
                Voltar ao início
              </Link>
            </div>
          ) : null}

          {preview && preview.status !== "pending" ? (
            <div className="mt-4 space-y-4">
              <Alert tone="info">
                Este convite já foi utilizado ou revogado.
              </Alert>
              <Link href="/login" className={buttonClass({ className: "w-full" })}>
                Entrar na conta
              </Link>
            </div>
          ) : null}

          {preview && preview.status === "pending" && preview.expired ? (
            <div className="mt-4 space-y-4">
              <Alert tone="error">
                Este convite expirou. Peça um novo link ao administrador.
              </Alert>
              <Link
                href={`/login?next=${encodeURIComponent(next)}`}
                className={buttonClass({ variant: "secondary", className: "w-full" })}
              >
                Ir para o login
              </Link>
            </div>
          ) : null}

          {preview && preview.status === "pending" && !preview.expired ? (
            <div className="mt-4 space-y-5">
              <p className="text-sm text-muted">
                Você foi convidado para{" "}
                <strong className="text-ink">{preview.orgName}</strong> como{" "}
                <Badge tone="accent">{ROLE_LABELS[preview.role]}</Badge>.
              </p>
              <p className="text-xs text-muted">
                Convite enviado para <strong>{preview.email}</strong>.
              </p>

              {!session ? (
                <div className="space-y-3">
                  <Alert tone="info">
                    Entre ou crie sua conta com o e-mail convidado para aceitar.
                  </Alert>
                  <Link
                    href={`/login?next=${encodeURIComponent(next)}`}
                    className={buttonClass({ className: "w-full" })}
                  >
                    Entrar e aceitar
                  </Link>
                  <Link
                    href={`/cadastro?convite=${encodeURIComponent(token)}`}
                    className={buttonClass({ variant: "secondary", className: "w-full" })}
                  >
                    Criar conta
                  </Link>
                </div>
              ) : session.user.email.toLowerCase() !== preview.email.toLowerCase() ? (
                <div className="space-y-3">
                  <Alert tone="error">
                    Você está conectado como {session.user.email}. Este convite
                    vale para {preview.email}.
                  </Alert>
                  <form action={logoutAction}>
                    <Button type="submit" variant="secondary" className="w-full">
                      Sair e entrar com outro e-mail
                    </Button>
                  </form>
                </div>
              ) : (
                <AcceptInviteForm token={token} />
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
