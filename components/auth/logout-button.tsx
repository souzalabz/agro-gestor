"use client";

import type { MouseEvent, ReactNode } from "react";
import { LogOut } from "lucide-react";
import { logoutAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";

/**
 * Antes de sair, tenta sincronizar e limpa os dados locais do aparelho.
 * Em dispositivo compartilhado, isso evita que o próximo usuário veja
 * fazendas, diários e a fila do usuário anterior.
 *
 * O módulo offline é importado sob demanda para não levar o Dexie a páginas
 * públicas (login, convite).
 */
export function LogoutButton({
  children,
  variant = "ghost",
  size = "sm",
  className,
  iconOnly = false,
}: {
  children?: ReactNode;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  className?: string;
  iconOnly?: boolean;
}) {
  async function handleClick(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    const form = event.currentTarget.form;

    try {
      const offline = await import("@/lib/offline/sync");

      try {
        await offline.syncNow();
      } catch {
        // Sem rede: a decisão abaixo cobre o risco de perder a fila.
      }

      const snapshot = await offline.getSyncSnapshot();

      if (snapshot.pending > 0) {
        const proceed = window.confirm(
          `Existem ${snapshot.pending} registro(s) ainda não sincronizado(s) neste aparelho. Sair agora pode perdê-los. Deseja continuar?`,
        );
        if (!proceed) return;
      }

      await offline.clearOfflineData();
    } catch {
      // Sem IndexedDB, não há dado local para limpar.
    }

    form?.requestSubmit();
  }

  return (
    <form action={logoutAction}>
      <Button
        type="submit"
        variant={variant}
        size={size}
        className={className}
        aria-label={iconOnly ? "Sair da conta" : undefined}
        title={iconOnly ? "Sair" : undefined}
        onClick={handleClick}
      >
        {iconOnly ? (
          <LogOut className="size-4" aria-hidden />
        ) : (
          <>
            <LogOut className="size-4" aria-hidden />
            {children}
          </>
        )}
      </Button>
    </form>
  );
}
