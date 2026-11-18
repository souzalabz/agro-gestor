import Link from "next/link";
import { Sprout, WifiOff } from "lucide-react";
import { buttonClass } from "@/components/ui/button";

export const metadata = { title: "Sem conexão — AgroGestor" };

export default function OfflinePage() {
  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-md rounded-xl border border-line bg-surface p-8 text-center">
        <span className="mx-auto grid size-11 place-items-center rounded-lg bg-brand-700 text-white">
          <Sprout className="size-6" aria-hidden />
        </span>
        <h1 className="mt-4 text-lg font-semibold">Você está sem conexão</h1>
        <p className="mt-2 text-sm text-muted">
          O AgroGestor vai funcionar offline no R1. Por enquanto, esta tela
          confirma que o aplicativo abriu sem rede.
        </p>
        <div className="mt-5 flex items-center justify-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-xs text-brand-900">
          <WifiOff className="size-3.5" aria-hidden />
          Os registros feitos no campo serão sincronizados quando o sinal voltar.
        </div>
        <Link href="/painel" className={buttonClass({ className: "mt-5 w-full" })}>
          Tentar novamente
        </Link>
      </div>
    </div>
  );
}
