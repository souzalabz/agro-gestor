import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

export default function AppNotFound() {
  return (
    <div className="mx-auto max-w-lg rounded-xl border border-line bg-surface p-8 text-center">
      <p className="text-sm font-medium text-muted">404</p>
      <h1 className="mt-1 text-lg font-semibold">Conteúdo não encontrado</h1>
      <p className="mt-2 text-sm text-muted">
        A página não existe ou você não tem acesso a este registro.
      </p>
      <Link
        href="/painel"
        className={buttonClass({ className: "mt-5 w-full" })}
      >
        Voltar ao painel
      </Link>
    </div>
  );
}
