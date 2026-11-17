import Link from "next/link";
import { Sprout, WifiOff } from "lucide-react";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[1fr_1fr]">
      <aside className="hidden bg-brand-800 p-10 text-brand-50 lg:flex lg:flex-col lg:justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-lg bg-white/10">
            <Sprout className="size-5" aria-hidden />
          </span>
          <span className="text-sm font-semibold tracking-tight">AgroGestor</span>
        </Link>

        <div className="max-w-md">
          <p className="inline-flex items-center gap-2 rounded-full bg-brand-700/70 px-3 py-1 text-xs font-medium">
            <WifiOff className="size-3.5" aria-hidden />
            Offline primeiro
          </p>
          <h1 className="mt-4 text-3xl font-semibold leading-tight tracking-tight">
            O caderno do campo, sem perder o custo de vista.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-brand-100">
            Registre operação, pesagem e diário no celular. O custo por hectare e
            por arroba é consequência, não planilha à parte.
          </p>
        </div>

        <p className="text-xs text-brand-200">
          Seus dados ficam isolados por organização e podem ser exportados.
        </p>
      </aside>

      <main className="flex min-h-dvh flex-col justify-center px-5 py-10 sm:px-10">
        <div className="mx-auto w-full max-w-md">
          <Link
            href="/"
            className="mb-8 inline-flex items-center gap-2.5 lg:hidden"
          >
            <span className="grid size-9 place-items-center rounded-lg bg-brand-700 text-white">
              <Sprout className="size-5" aria-hidden />
            </span>
            <span className="text-sm font-semibold tracking-tight">
              AgroGestor
            </span>
          </Link>
          {children}
        </div>
        <p className="mx-auto mt-10 max-w-md text-center text-xs text-muted">
          Ao continuar você concorda com os termos de uso e a política de
          privacidade.
        </p>
      </main>
    </div>
  );
}
