"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { getOfflineDb } from "@/lib/offline/db";
import {
  filterSearch,
  type SearchEntry,
} from "@/lib/search";

const PAGES: SearchEntry[] = [
  { id: "painel", label: "Painel", description: "Operação e alertas", href: "/painel", group: "Páginas" },
  { id: "fazendas", label: "Fazendas", description: "Cadastro e área", href: "/fazendas", group: "Páginas" },
  { id: "clima", label: "Clima", description: "Previsão por fazenda", href: "/clima", group: "Páginas" },
  { id: "lavoura", label: "Lavoura", description: "Talhões e operações", href: "/lavoura", group: "Páginas" },
  { id: "colheita", label: "Colheita", description: "Sacas e produtividade", href: "/colheita", group: "Páginas" },
  { id: "diario", label: "Diário", description: "Registros de campo", href: "/diario", group: "Páginas" },
  { id: "rebanho", label: "Rebanho", description: "Animais, lotes e pesagens", href: "/rebanho", group: "Páginas" },
  { id: "sanidade", label: "Sanidade", description: "Vacinas, carência e planos", href: "/sanidade", group: "Páginas" },
  { id: "reproducao", label: "Reprodução", description: "Cio, IATF e parto", href: "/reproducao", group: "Páginas" },
  { id: "estoque", label: "Estoque", description: "Insumos e movimentos", href: "/estoque", group: "Páginas" },
  { id: "frota", label: "Frota", description: "Máquinas e custo/hora", href: "/frota", group: "Páginas" },
  { id: "financeiro", label: "Financeiro", description: "Contas a pagar e receber", href: "/financeiro", group: "Páginas" },
  { id: "contabil", label: "Contábil", description: "Competência e livro caixa", href: "/contabil", group: "Páginas" },
  { id: "custos", label: "Custos", description: "Custo por hectare e arroba", href: "/custos", group: "Páginas" },
  { id: "margem", label: "Margem", description: "Safra, lote e atividade", href: "/margem", group: "Páginas" },
  { id: "relatorios", label: "Relatórios", description: "CSV, PDF e agenda", href: "/relatorios", group: "Páginas" },
  { id: "plano", label: "Plano e cobrança", description: "Assinatura e faturas", href: "/plano", group: "Páginas" },
  { id: "equipe", label: "Equipe", description: "Pessoas, convites e papéis", href: "/equipe", group: "Páginas" },
  { id: "auditoria", label: "Auditoria", description: "Histórico de alterações", href: "/auditoria", group: "Páginas" },
  { id: "conflitos", label: "Conflitos", description: "Edições concorrentes", href: "/conflitos", group: "Páginas" },
  { id: "importar", label: "Importar planilha", description: "Talhões, animais e estoque", href: "/importar", group: "Ações" },
  { id: "conciliacao", label: "Conciliação OFX", description: "Extrato e títulos", href: "/financeiro/conciliacao", group: "Ações" },
  {
    id: "comecar",
    label: "Configuração inicial",
    description: "Onboarding guiado",
    href: "/comecar",
    group: "Ações",
  },
  {
    id: "configuracoes",
    label: "Configurações",
    description: "Organização e perfil",
    href: "/configuracoes",
    group: "Páginas",
  },
];

const ADMIN_ENTRY: SearchEntry = {
  id: "admin",
  label: "Admin interno",
  description: "Visão cross-organization",
  href: "/admin",
  group: "Ações",
};

export function GlobalSearch({
  isPlatformAdmin,
  compact = false,
}: {
  isPlatformAdmin?: boolean;
  compact?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [dynamic, setDynamic] = useState<SearchEntry[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const allEntries = useMemo(
    () =>
      isPlatformAdmin
        ? [...PAGES, ADMIN_ENTRY, ...dynamic]
        : [...PAGES, ...dynamic],
    [isPlatformAdmin, dynamic],
  );

  const results = useMemo(
    () => filterSearch(allEntries, query, 14),
    [allEntries, query],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    let active = true;

    void (async () => {
      const db = getOfflineDb();
      const [farms, fields, animals, items, machines] = await Promise.all([
        db.farms.orderBy("name").toArray(),
        db.fields.toArray(),
        db.animals.limit(1000).toArray(),
        db.items.orderBy("name").toArray(),
        db.machines.limit(300).toArray(),
      ]);
      if (!active) return;

      const farmNames = new Map(farms.map((farm) => [farm.id, farm.name]));
      const entries: SearchEntry[] = [
        ...farms.map((farm) => ({
          id: `farm-${farm.id}`,
          label: farm.name,
          description: farm.city
            ? `Fazenda · ${farm.city}${farm.state ? `/${farm.state}` : ""}`
            : "Fazenda",
          href: `/fazendas/${farm.id}`,
          group: "Fazendas",
        })),
        ...fields.map((field) => ({
          id: `field-${field.id}`,
          label: field.name,
          description: `Talhão · ${farmNames.get(field.farm_id) ?? "fazenda"}`,
          href: "/lavoura",
          group: "Talhões",
        })),
        ...animals.map((animal) => ({
          id: `animal-${animal.id}`,
          label: animal.tag,
          description: `Animal · ${farmNames.get(animal.farm_id) ?? "fazenda"}`,
          href: "/rebanho",
          group: "Animais",
        })),
        ...items.map((item) => ({
          id: `item-${item.id}`,
          label: item.name,
          description: `Insumo · ${item.unit}`,
          href: "/estoque",
          group: "Estoque",
        })),
        ...machines.map((machine) => ({
          id: `machine-${machine.id}`,
          label: machine.name,
          description: `Máquina · ${farmNames.get(machine.farm_id) ?? "fazenda"}`,
          href: "/frota",
          group: "Frota",
        })),
      ];
      setDynamic(entries);
    })();

    return () => {
      active = false;
    };
  }, [open]);

  function go(entry: SearchEntry) {
    setOpen(false);
    setQuery("");
    setDynamic([]);
    router.push(entry.href);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Buscar no AgroGestor"
        className={
          compact
            ? "grid size-9 place-items-center rounded-lg border border-line bg-surface text-muted hover:text-ink"
            : "flex w-full items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-muted hover:text-ink"
        }
      >
        <Search className="size-4 shrink-0" aria-hidden />
        {!compact ? (
          <>
            <span className="flex-1 text-left">Buscar…</span>
            <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 text-[10px] text-muted">
              Ctrl K
            </kbd>
          </>
        ) : null}
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-brand-900/40 px-4 pt-[12vh]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Buscar no AgroGestor"
            className="w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
          >
            <div className="flex items-center gap-2 border-b border-line px-4">
              <Search className="size-4 text-muted" aria-hidden />
              <input
                ref={inputRef}
                role="combobox"
                aria-expanded="true"
                aria-controls="search-results"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    setActiveIndex((current) =>
                      Math.min(current + 1, Math.max(0, results.length - 1)),
                    );
                  }
                  if (event.key === "ArrowUp") {
                    event.preventDefault();
                    setActiveIndex((current) => Math.max(0, current - 1));
                  }
                  if (event.key === "Enter" && results[activeIndex]) {
                    event.preventDefault();
                    go(results[activeIndex]);
                  }
                }}
                placeholder="Busque página, fazenda, animal, talhão…"
                className="h-14 w-full bg-transparent text-sm outline-none"
              />
              <kbd className="rounded border border-line bg-canvas px-1.5 py-0.5 text-[10px] text-muted">
                Esc
              </kbd>
            </div>

            <ul
              id="search-results"
              role="listbox"
              className="max-h-[60vh] overflow-y-auto py-1"
            >
              {results.length === 0 ? (
                <li className="px-4 py-8 text-center text-sm text-muted">
                  Nada encontrado para “{query}”.
                </li>
              ) : (
                results.map((entry, index) => {
                  const showGroup =
                    index === 0 || results[index - 1].group !== entry.group;
                  return (
                    <li key={entry.id} role="option" aria-selected={index === activeIndex}>
                      {showGroup ? (
                        <p className="px-4 pb-1 pt-3 text-[11px] font-medium uppercase tracking-wide text-muted">
                          {entry.group}
                        </p>
                      ) : null}
                      <button
                        type="button"
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={() => go(entry)}
                        className={`flex w-full items-center justify-between gap-3 px-4 py-2 text-left ${
                          index === activeIndex ? "bg-brand-50" : ""
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">
                            {entry.label}
                          </span>
                          <span className="block truncate text-xs text-muted">
                            {entry.description}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs text-muted">
                          ↵
                        </span>
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </div>
        </div>
      ) : null}
    </>
  );
}
