"use client";

import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-lg rounded-xl border border-line bg-surface p-8 text-center">
      <h1 className="text-lg font-semibold">Não foi possível carregar esta tela</h1>
      <p className="mt-2 text-sm text-muted">
        Verifique a conexão com o banco e tente novamente. Nenhum dado foi
        alterado.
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
  );
}
