import Link from "next/link";
import {
  ArrowRight,
  Beef,
  CheckCircle2,
  Sprout,
  WifiOff,
} from "lucide-react";
import { PricingPlans } from "@/components/marketing/pricing-plans";
import { buttonClass } from "@/components/ui/button";
import { getSession } from "@/lib/auth";
import { listPublicPlans } from "@/server/services/public-plans";
import { whatsappLink } from "@/lib/whatsapp";

export const metadata = {
  title: "Planos e preços — AgroGestor",
  description:
    "Planos para uma ou mais fazendas, com custo por hectare e por arroba, offline e sem planilha paralela.",
};

const FAQ = [
  {
    question: "Preciso de internet no campo?",
    answer:
      "Não. O registro entra no aparelho e sincroniza quando a conexão volta. O escritório vê o dado consolidado depois.",
  },
  {
    question: "Posso trocar de plano depois?",
    answer:
      "Sim. O proprietário ou administrador troca o plano pelo próprio sistema; a fatura do período é gerada para pagamento manual.",
  },
  {
    question: "O que acontece no fim da avaliação?",
    answer:
      "Você escolhe um plano para continuar. Os dados permanecem na sua organização e podem ser exportados a qualquer momento.",
  },
  {
    question: "Como é feita a cobrança?",
    answer:
      "Nesta fase, a fatura é emitida no sistema e paga por Pix, boleto ou transferência. A cobrança recorrente automática entra na integração com o gateway.",
  },
];

export default async function PricingPage() {
  const session = await getSession();
  const plans = await listPublicPlans();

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
          {session ? (
            <Link href="/painel" className={buttonClass({ size: "sm" })}>
              Ir ao painel
            </Link>
          ) : (
            <>
              <Link href="/login" className={buttonClass({ variant: "ghost", size: "sm" })}>
                Entrar
              </Link>
              <Link href="/cadastro" className={buttonClass({ size: "sm" })}>
                Criar conta
              </Link>
            </>
          )}
        </nav>
      </header>

      <main className="mx-auto w-full max-w-6xl px-5 pb-16">
        <section className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-medium text-brand-800">
            <WifiOff className="size-3.5" aria-hidden />
            14 dias de avaliação · sem cartão
          </span>
          <h1 className="mt-5 text-3xl font-semibold leading-tight tracking-tight sm:text-4xl lg:text-5xl">
            Preço claro para uma fazenda que não para.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-muted sm:text-base">
            Escolha pelo tamanho da operação. Todos os planos incluem registro
            offline, custo por hectare e por arroba e exportação dos seus dados.
          </p>
        </section>

        <section className="mt-8">
          <PricingPlans plans={plans} />
        </section>

        <section className="mt-14 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-line bg-surface p-5">
            <WifiOff className="size-5 text-brand-700" aria-hidden />
            <h2 className="mt-3 text-sm font-semibold">Offline de verdade</h2>
            <p className="mt-1 text-sm text-muted">
              A operação acontece no curral e no talhão. O sistema acompanha,
              com ou sem sinal.
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-5">
            <Beef className="size-5 text-brand-700" aria-hidden />
            <h2 className="mt-3 text-sm font-semibold">Grão e gado juntos</h2>
            <p className="mt-1 text-sm text-muted">
              Máquina, pasto, insumo e mão de obra no mesmo centro de custo.
            </p>
          </div>
          <div className="rounded-xl border border-line bg-surface p-5">
            <CheckCircle2 className="size-5 text-brand-700" aria-hidden />
            <h2 className="mt-3 text-sm font-semibold">Número com origem</h2>
            <p className="mt-1 text-sm text-muted">
              Custo por hectare, custo por arroba e margem com os lançamentos
              que compõem cada valor.
            </p>
          </div>
        </section>

        <section className="mt-14">
          <h2 className="text-center text-2xl font-semibold tracking-tight">
            Perguntas frequentes
          </h2>
          <div className="mx-auto mt-6 grid max-w-3xl gap-3">
            {FAQ.map((item) => (
              <details
                key={item.question}
                className="rounded-xl border border-line bg-surface p-4"
              >
                <summary className="cursor-pointer text-sm font-medium">
                  {item.question}
                </summary>
                <p className="mt-2 text-sm text-muted">{item.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mt-14 rounded-3xl bg-brand-800 px-6 py-10 text-center text-brand-50 sm:px-10">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Comece pela avaliação. Decida com o custo na mão.
          </h2>
          <p className="mx-auto mt-3 max-w-2xl text-sm text-brand-100">
            Cadastre a fazenda, importe o que já tem e veja o custo por hectare
            e por arroba aparecer nos primeiros registros.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/cadastro"
              className={buttonClass({
                className: "bg-white text-brand-900 hover:bg-brand-100",
              })}
            >
              Começar avaliação
              <ArrowRight className="size-4" aria-hidden />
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
            <a
              href={whatsappLink(
                null,
                "Olá! Quero conhecer o AgroGestor para a minha fazenda.",
              )}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass({
                variant: "ghost",
                className: "text-brand-50 hover:bg-brand-700/60",
              })}
            >
              Falar no WhatsApp
            </a>
          </div>
        </section>
      </main>

      <footer className="border-t border-line px-5 py-6 text-center text-xs text-muted">
        AgroGestor · gestão de fazenda mista ·{" "}
        <Link href="/precos" className="underline">
          planos
        </Link>
      </footer>
    </div>
  );
}
