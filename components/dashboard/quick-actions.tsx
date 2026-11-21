import Link from "next/link";
import {
  Beef,
  BookOpen,
  CloudSun,
  FileText,
  Wallet,
} from "lucide-react";

const ACTIONS = [
  { href: "/diario", label: "Novo diário", icon: BookOpen },
  { href: "/rebanho", label: "Pesagem", icon: Beef },
  { href: "/financeiro", label: "Nova conta", icon: Wallet },
  { href: "/clima", label: "Clima", icon: CloudSun },
  { href: "/relatorios", label: "Relatórios", icon: FileText },
];

export function QuickActions() {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {ACTIONS.map((action) => {
        const Icon = action.icon;
        return (
          <Link
            key={action.href}
            href={action.href}
            className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2.5 text-sm font-medium hover:bg-canvas"
          >
            <Icon className="size-4 text-brand-600" aria-hidden />
            {action.label}
          </Link>
        );
      })}
    </div>
  );
}
