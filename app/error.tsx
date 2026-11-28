"use client";

import { useEffect } from "react";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Não registra a mensagem crua: pode conter dados de query/tenant.
    if (process.env.NODE_ENV !== "production" && error.digest) {
      console.error("Erro de interface", error.digest);
    }
  }, [error.digest]);

  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-md rounded-xl border border-line bg-surface p-8 text-center">
        <h1 className="text-xl font-semibold">Não foi possível carregar</h1>
        <p className="mt-2 text-sm text-muted">
          Tente novamente. Se o problema continuar, verifique a conexão ou fale
          com o administrador.
        </p>
        <div className="mt-5 grid gap-2">
          <button
            type="button"
            onClick={reset}
            className={buttonClass({ className: "w-full" })}
          >
            Tentar novamente
          </button>
          <Link
            href="/painel"
            className={buttonClass({ variant: "secondary", className: "w-full" })}
          >
            Voltar ao painel
          </Link>
        </div>
      </div>
    </main>
  );
}
