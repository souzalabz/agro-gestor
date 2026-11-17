import { logoutAction } from "@/app/actions/auth";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { requireSession } from "@/lib/auth";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireSession();

  if (!session.active) {
    return (
      <div className="grid min-h-dvh place-items-center px-4">
        <div className="w-full max-w-md rounded-xl border border-line bg-surface p-8 text-center">
          <h1 className="text-lg font-semibold">Sem acesso ativo</h1>
          <p className="mt-2 text-sm text-muted">
            Seu usuário não está em nenhuma organização ativa. Peça um convite
            ao administrador da fazenda ou crie uma nova conta.
          </p>
          <form action={logoutAction} className="mt-5">
            <Button type="submit" variant="secondary">
              Sair
            </Button>
          </form>
        </div>
      </div>
    );
  }

  return <AppShell session={session}>{children}</AppShell>;
}
