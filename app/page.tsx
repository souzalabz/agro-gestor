import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  ClipboardList,
  Layers,
  Sprout,
  WifiOff,
} from "lucide-react";
import { getSession } from "@/lib/auth";
import { buttonClass } from "@/components/ui/button";

export default async function Home() {
  const session = await getSession();
  if (session) redirect("/painel");

  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-lg bg-brand-700 text-white">
            <Sprout className="size-5" aria-hidden />
          </span>
          <span className="text-sm font-semibold tracking-tight">AgroGestor</span>
        </Link>
        <nav className="flex items-center gap-2">
          <Link href="/precos" className={buttonClass({ variant: "ghost", size: "sm" })}>
            Planos
          </Link>
          <Link href="/login" className={buttonClass({ variant: "ghost", size: "sm" })}>
            Entrar
          </Link>
          <Link href="/cadastro" className={buttonClass({ size: "sm" })}>
            Criar conta
          </Link>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-6xl px-5 pb-16">
        <section className="rounded-3xl bg-brand-800 px-6 py-10 text-brand-50 sm:px-10 lg:py-16">
          <span className="inline-flex items-center gap-2 rounded-full bg-brand-700/70 px-3 py-1 text-xs font-medium">
            <WifiOff className="size-3.5" aria-hidden />
            Feito para funcionar sem sinal
          </span>

          <h1 className="mt-5 max-w-3xl text-3xl font-semibold leading-tight tracking-tight sm:text-4xl lg:text-5xl">
            Grão e gado na mesma conta. Custo por hectare e por arroba sem
            planilha.
          </h1>

          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-brand-100 sm:text-base">
            O AgroGestor registra a operação no campo em dois toques, mesmo
            offline, e transforma o dado em custo por talhão, lote e atividade.
          </p>

          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/cadastro"
              className={buttonClass({
                className: "bg-white text-brand-900 hover:bg-brand-100",
              })}
            >
              Começar agora
              <ArrowRight className="size-4" aria-hidden />
            </Link>
            <Link
              href="/precos"
              className={buttonClass({
                variant: "ghost",
                className: "text-brand-50 hover:bg-brand-700/60",
              })}
            >
              Ver planos
            </Link>
            <Link
              href="/login"
              className={buttonClass({
                variant: "ghost",
                className: "text-brand-50 hover:bg-brand-700/60",
              })}
            >
              Já tenho conta
            </Link>
          </div>

          <p className="mt-6 text-xs text-brand-200">
            14 dias de avaliação · dados isolados por organização · exportáveis
          </p>
        </section>

        <section className="mt-10 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-line bg-surface p-5">
            <WifiOff className="size-5 text-brand-700" aria-hidden />
            <h2 className="mt-3 text-sm font-semibold">
              Offline de verdade
            </h2>
            <p className="mt-1 text-sm text-muted">
              A fazenda não tem sinal. O registro entra local, sincroniza depois
              e nunca duplica.
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-5">
            <Layers className="size-5 text-brand-700" aria-hidden />
            <h2 className="mt-3 text-sm font-semibold">
              Misto por natureza
            </h2>
            <p className="mt-1 text-sm text-muted">
              Lavoura e rebanho compartilham máquina, pasto e mão de obra no
              mesmo centro de custo.
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-5">
            <ClipboardList className="size-5 text-brand-700" aria-hidden />
            <h2 className="mt-3 text-sm font-semibold">
              Simples no campo
            </h2>
            <p className="mt-1 text-sm text-muted">
              Alvo grande, vocabulário do produtor e dois toques por tarefa. O
              escritório ganha o detalhe.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-line px-5 py-6 text-center text-xs text-muted">
        AgroGestor · gestão de fazenda mista ·{" "}
        <Link href="/precos" className="underline">
          planos e preços
        </Link>
      </footer>
    </div>
  );
}
