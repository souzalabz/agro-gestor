"use client";

import { useEffect } from "react";
import { syncNow } from "@/lib/offline/sync";

/**
 * Mantém a fila offline viva: sincroniza ao abrir o app, ao voltar a conexão,
 * ao retornar para a aba e a cada minuto enquanto online.
 */
export function OfflineProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  useEffect(() => {
    let active = true;

    const run = () => {
      if (active) void syncNow();
    };

    run();

    const onOnline = () => run();
    const onVisible = () => {
      if (document.visibilityState === "visible") run();
    };

    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => {
      if (navigator.onLine) run();
    }, 60_000);

    return () => {
      active = false;
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, []);

  return <>{children}</>;
}
