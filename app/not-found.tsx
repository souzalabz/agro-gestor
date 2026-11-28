import Link from "next/link";
import { buttonClass } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-md rounded-xl border border-line bg-surface p-8 text-center">
        <p className="text-sm font-medium text-muted">404</p>
        <h1 className="mt-1 text-xl font-semibold">Página não encontrada</h1>
        <p className="mt-2 text-sm text-muted">
          O endereço não existe ou você não tem acesso a este conteúdo.
        </p>
        <Link href="/painel" className={buttonClass({ className: "mt-5 w-full" })}>
          Voltar ao painel
        </Link>
      </div>
    </main>
  );
}
