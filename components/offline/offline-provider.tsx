"use client";

import { useEffect } from "react";
import { ensureOfflineScope, syncNow } from "@/lib/offline/sync";

/**
 * Mantém a fila offline viva: sincroniza ao abrir o app, ao voltar a conexão,
 * ao retornar para a aba e a cada minuto enquanto online.
 *
 * Também isola o cache local por usuário+organização: ao trocar de conta ou
 * org, limpa o IndexedDB antes de sincronizar para não exibir dados do tenant
 * anterior.
 */
export function OfflineProvider({
  userId,
  orgId,
  children,
}: {
  userId: string;
  orgId: string | null;
  children: React.ReactNode;
}) {
  useEffect(() => {
    let active = true;
    let ready = false;

    const run = async () => {
      if (!active) return;
      if (!ready) {
        try {
          await ensureOfflineScope(userId, orgId);
        } catch {
          // Sem IndexedDB o app continua online; não bloqueia a UI.
        }
        ready = true;
      }
      if (active) void syncNow();
    };

    void run();

    const onOnline = () => void run();
    const onVisible = () => {
      if (document.visibilityState === "visible") void run();
    };

    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => {
      if (navigator.onLine) void run();
    }, 60_000);

    return () => {
      active = false;
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [userId, orgId]);

  return <>{children}</>;
}
