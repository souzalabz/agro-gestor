import Link from "next/link";
import { LogOut, Sprout } from "lucide-react";
import { logoutAction } from "@/app/actions/auth";
import { switchOrgAction } from "@/app/actions/org";
import { NavLinks } from "@/components/nav-links";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import type { SessionContext } from "@/lib/auth";
import { initials } from "@/lib/format";
import { ROLE_LABELS } from "@/lib/rbac";

function Brand() {
  return (
    <Link href="/painel" className="flex items-center gap-2.5">
      <span className="grid size-9 place-items-center rounded-lg bg-brand-700 text-white">
        <Sprout className="size-5" aria-hidden />
      </span>
      <span className="leading-tight">
        <span className="block text-sm font-semibold tracking-tight">
          AgroGestor
        </span>
        <span className="block text-[11px] text-muted">gestão de fazenda</span>
      </span>
    </Link>
  );
}

function OrgSwitcher({ session }: { session: SessionContext }) {
  const active = session.active;
  if (!active) return null;

  if (session.memberships.length <= 1) {
    return (
      <div className="rounded-xl border border-line bg-canvas px-3 py-2.5">
        <p className="truncate text-sm font-medium">{active.organization.name}</p>
        <p className="mt-0.5 text-xs text-muted">
          {ROLE_LABELS[active.membership.role]}
        </p>
      </div>
    );
  }

  return (
    <form
      action={switchOrgAction}
      className="rounded-xl border border-line bg-canvas p-2.5"
    >
      <label htmlFor="orgId" className="sr-only">
        Organização ativa
      </label>
      <Select
        id="orgId"
        name="orgId"
        defaultValue={active.membership.orgId}
        className="mb-2 h-9 bg-surface text-xs"
      >
        {session.memberships.map((item) => (
          <option key={item.membership.orgId} value={item.membership.orgId}>
            {item.organization.name}
          </option>
        ))}
      </Select>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-muted">
          {ROLE_LABELS[active.membership.role]}
        </span>
        <Button type="submit" size="sm" variant="secondary">
          Trocar
        </Button>
      </div>
    </form>
  );
}

function UserBlock({ session }: { session: SessionContext }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-200 text-xs font-semibold text-brand-900">
        {initials(session.user.fullName || session.user.email)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          {session.user.fullName || "Sem nome"}
        </p>
        <p className="truncate text-xs text-muted">{session.user.email}</p>
      </div>
      <form action={logoutAction}>
        <Button
          type="submit"
          variant="ghost"
          size="sm"
          aria-label="Sair da conta"
          title="Sair"
        >
          <LogOut className="size-4" aria-hidden />
        </Button>
      </form>
    </div>
  );
}

export function AppShell({
  session,
  children,
}: {
  session: SessionContext;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[268px_1fr]">
      <aside className="hidden border-r border-line bg-surface p-4 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <Brand />
        {session.active ? (
          <div className="mt-6">
            <OrgSwitcher session={session} />
          </div>
        ) : null}
        <div className="mt-6 flex-1 overflow-y-auto">
          <NavLinks />
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-line pt-4 text-xs text-muted">
          <Badge tone="neutral">R0</Badge>
          <Link href="/configuracoes" className="hover:text-ink">
            v0.1
          </Link>
        </div>
        <div className="mt-4 border-t border-line pt-4">
          <UserBlock session={session} />
        </div>
      </aside>

      <div className="flex min-h-dvh flex-col">
        <header className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur lg:hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <Brand />
            <div className="flex items-center gap-2">
              <span className="max-w-36 truncate text-xs text-muted">
                {session.active?.organization.name}
              </span>
              <form action={logoutAction}>
                <Button
                  type="submit"
                  variant="ghost"
                  size="sm"
                  aria-label="Sair da conta"
                >
                  <LogOut className="size-4" aria-hidden />
                </Button>
              </form>
            </div>
          </div>
          <NavLinks compact />
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
          {children}
        </main>

        <footer className="border-t border-line px-4 py-4 text-xs text-muted sm:px-6 lg:px-10">
          AgroGestor · fundação R0 · cada organização vê apenas os próprios dados
        </footer>
      </div>
    </div>
  );
}
