"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlertTriangle,
  Beef,
  BookOpen,
  BookText,
  Calculator,
  CloudSun,
  CreditCard,
  FileText,
  HeartPulse,
  LayoutDashboard,
  MapPin,
  Package,
  ScrollText,
  Settings,
  ShieldCheck,
  Sprout,
  Syringe,
  TrendingUp,
  Truck,
  Upload,
  Users,
  Wallet,
  Wheat,
} from "lucide-react";
import { cn } from "@/lib/utils";

const items = [
  { href: "/painel", label: "Painel", icon: LayoutDashboard },
  { href: "/fazendas", label: "Fazendas", icon: MapPin },
  { href: "/lavoura", label: "Lavoura", icon: Sprout },
  { href: "/clima", label: "Clima", icon: CloudSun },
  { href: "/colheita", label: "Colheita", icon: Wheat },
  { href: "/diario", label: "Diário", icon: BookOpen },
  { href: "/rebanho", label: "Rebanho", icon: Beef },
  { href: "/sanidade", label: "Sanidade", icon: Syringe },
  { href: "/reproducao", label: "Reprodução", icon: HeartPulse },
  { href: "/estoque", label: "Estoque", icon: Package },
  { href: "/frota", label: "Frota", icon: Truck },
  { href: "/financeiro", label: "Financeiro", icon: Wallet },
  { href: "/contabil", label: "Contábil", icon: BookText },
  { href: "/custos", label: "Custos", icon: Calculator },
  { href: "/margem", label: "Margem", icon: TrendingUp },
  { href: "/relatorios", label: "Relatórios", icon: FileText },
  { href: "/plano", label: "Plano", icon: CreditCard },
  { href: "/equipe", label: "Equipe", icon: Users },
  { href: "/auditoria", label: "Auditoria", icon: ScrollText },
  { href: "/conflitos", label: "Conflitos", icon: AlertTriangle },
  { href: "/importar", label: "Importar", icon: Upload },
  { href: "/configuracoes", label: "Configurações", icon: Settings },
];

export function NavLinks({
  compact = false,
  isPlatformAdmin = false,
}: {
  compact?: boolean;
  isPlatformAdmin?: boolean;
}) {
  const pathname = usePathname();
  const links = isPlatformAdmin
    ? [...items, { href: "/admin", label: "Admin", icon: ShieldCheck }]
    : items;

  return (
    <nav
      aria-label="Navegação principal"
      className={compact ? "flex gap-1 overflow-x-auto px-2 py-2" : "space-y-1"}
    >
      {links.map((item) => {
        const active =
          pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-lg text-sm font-medium transition-colors",
              compact ? "shrink-0 px-3 py-2" : "px-3 py-2.5",
              active
                ? "bg-brand-100 text-brand-900"
                : "text-muted hover:bg-brand-50 hover:text-ink",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
