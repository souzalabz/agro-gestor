"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Printer, RefreshCw } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  costReport,
  financeReport,
  harvestReport,
  healthReport,
  herdReport,
  stockReport,
  toCsv,
  type ReportTable,
} from "@/lib/reports";
import {
  getOfflineDb,
  type LocalAnimal,
  type LocalCostCenter,
  type LocalFarm,
  type LocalField,
  type LocalFinanceAccount,
  type LocalFinanceEntry,
  type LocalHarvest,
  type LocalHealthEvent,
  type LocalItem,
  type LocalLot,
  type LocalStockMovement,
  type LocalWarehouse,
  type LocalWeighing,
} from "@/lib/offline/db";
import {
  getSyncSnapshot,
  syncNow,
  type SyncSnapshot,
} from "@/lib/offline/sync";

type ReportsData = {
  farms: LocalFarm[];
  fields: LocalField[];
  lots: LocalLot[];
  warehouses: LocalWarehouse[];
  animals: LocalAnimal[];
  weighings: LocalWeighing[];
  items: LocalItem[];
  movements: LocalStockMovement[];
  healthEvents: LocalHealthEvent[];
  harvests: LocalHarvest[];
  accounts: LocalFinanceAccount[];
  centers: LocalCostCenter[];
  entries: LocalFinanceEntry[];
  snapshot: SyncSnapshot;
};

const PREVIEW_ROWS = 12;

function escapeHtml(value: string | number | null): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function ReportsClient({
  canViewFinance,
}: {
  canViewFinance: boolean;
}) {
  const [data, setData] = useState<ReportsData | null>(null);
  const [activeKey, setActiveKey] = useState("herd");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const db = getOfflineDb();
    const [
      farms,
      fields,
      lots,
      warehouses,
      animals,
      weighings,
      items,
      movements,
      healthEvents,
      harvests,
      accounts,
      centers,
      entries,
      snapshot,
    ] = await Promise.all([
      db.farms.orderBy("name").toArray(),
      db.fields.toArray(),
      db.lots.orderBy("name").toArray(),
      db.warehouses.orderBy("name").toArray(),
      db.animals.toArray(),
      db.weighings.toArray(),
      db.items.orderBy("name").toArray(),
      db.stockMovements.toArray(),
      db.healthEvents.toArray(),
      db.harvests.toArray(),
      canViewFinance
        ? db.financeAccounts.orderBy("name").toArray()
        : Promise.resolve([] as LocalFinanceAccount[]),
      canViewFinance
        ? db.costCenters.toArray()
        : Promise.resolve([] as LocalCostCenter[]),
      canViewFinance
        ? db.financeEntries.toArray()
        : Promise.resolve([] as LocalFinanceEntry[]),
      getSyncSnapshot(),
    ]);

    setData({
      farms,
      fields,
      lots,
      warehouses,
      animals,
      weighings,
      items,
      movements,
      healthEvents,
      harvests,
      accounts,
      centers,
      entries,
      snapshot,
    });
  }, [canViewFinance]);

  useEffect(() => {
    let active = true;

    const run = () => {
      if (active) void load();
    };

    run();
    window.addEventListener("agro:sync", run);
    return () => {
      active = false;
      window.removeEventListener("agro:sync", run);
    };
  }, [load]);

  const reports = useMemo<ReportTable[]>(() => {
    if (!data) return [];

    return [
      herdReport({
        farms: data.farms,
        lots: data.lots,
        animals: data.animals,
        weighings: data.weighings,
      }),
      stockReport({
        farms: data.farms,
        warehouses: data.warehouses,
        items: data.items,
        movements: data.movements,
      }),
      ...(canViewFinance
        ? [
            financeReport({
              farms: data.farms,
              centers: data.centers,
              accounts: data.accounts,
              entries: data.entries,
            }),
            costReport({
              farms: data.farms,
              fields: data.fields,
              centers: data.centers,
              entries: data.entries,
            }),
          ]
        : []),
      harvestReport({
        farms: data.farms,
        fields: data.fields,
        harvests: data.harvests,
      }),
      healthReport({
        farms: data.farms,
        lots: data.lots,
        animals: data.animals,
        events: data.healthEvents,
      }),
    ];
  }, [data, canViewFinance]);

  const active =
    reports.find((report) => report.key === activeKey) ?? reports[0] ?? null;

  function download(report: ReportTable) {
    const csv = toCsv(report.headers, report.rows);
    const blob = new Blob(["\ufeff", csv], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = report.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setMessage(`${report.filename} gerado com ${report.rows.length} linha(s).`);
  }

  function print(report: ReportTable) {
    const win = window.open("", "_blank", "width=980,height=720");
    if (!win) {
      setMessage("Libere pop-ups para imprimir o relatório.");
      return;
    }

    const body = report.rows
      .map(
        (row) =>
          `<tr>${row
            .map((cell) => `<td>${escapeHtml(cell)}</td>`)
            .join("")}</tr>`,
      )
      .join("");

    win.document.write(`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(report.title)} — AgroGestor</title>
  <style>
    body { font-family: system-ui, -apple-system, Segoe UI, sans-serif; margin: 24px; color: #17231b; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    p { color: #5b6b60; font-size: 12px; margin: 0 0 16px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th, td { border: 1px solid #d7ded8; padding: 4px 6px; text-align: left; vertical-align: top; }
    th { background: #eef5ef; }
    tr:nth-child(even) td { background: #f8faf8; }
    @media print { body { margin: 12mm; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(report.title)}</h1>
  <p>AgroGestor · ${new Date().toLocaleString("pt-BR")} · ${report.rows.length} linha(s)</p>
  <table>
    <thead><tr>${report.headers
      .map((header) => `<th>${escapeHtml(header)}</th>`)
      .join("")}</tr></thead>
    <tbody>${body}</tbody>
  </table>
</body>
</html>`);
    win.document.close();
    win.focus();
    win.print();
  }

  async function handleSync() {
    setBusy(true);
    try {
      await syncNow();
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted">
          Preparando os relatórios deste aparelho…
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <Alert tone="info">
        Relatórios gerados no aparelho, com os dados já sincronizados. CSV abre
        no Excel e a impressão permite salvar em PDF.
      </Alert>

      {message ? <Alert tone="success">{message}</Alert> : null}

      <div className="flex flex-wrap gap-2">
        {reports.map((report) => (
          <Button
            key={report.key}
            type="button"
            size="sm"
            variant={active?.key === report.key ? "primary" : "secondary"}
            onClick={() => {
              setActiveKey(report.key);
              setMessage(null);
            }}
          >
            {report.title}
            <span className="ml-1 text-xs opacity-75">{report.rows.length}</span>
          </Button>
        ))}
      </div>

      {active ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle>{active.title}</CardTitle>
                <CardDescription>
                  {active.filename} · {active.rows.length} linha(s) ·{" "}
                  {active.headers.length} coluna(s)
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => download(active)}
                >
                  <Download className="size-4" aria-hidden />
                  Baixar CSV
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => print(active)}
                >
                  <Printer className="size-4" aria-hidden />
                  Imprimir / PDF
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {active.rows.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">
                Nenhum registro para este relatório ainda.
              </p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                        {active.headers.map((header) => (
                          <th
                            key={header}
                            className="whitespace-nowrap py-2 pr-3 font-medium"
                          >
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {active.rows.slice(0, PREVIEW_ROWS).map((row, index) => (
                        <tr key={index}>
                          {row.map((cell, cellIndex) => (
                            <td
                              key={cellIndex}
                              className="whitespace-nowrap py-2 pr-3"
                            >
                              {cell ?? "—"}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {active.rows.length > PREVIEW_ROWS ? (
                  <p className="mt-3 text-xs text-muted">
                    Prévia com {PREVIEW_ROWS} linhas. O arquivo e a impressão
                    incluem todas as {active.rows.length}.
                  </p>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-2 pt-5">
          <div className="text-xs text-muted">
            {data.animals.length} animal(is) · {data.entries.length} conta(s) ·{" "}
            {data.snapshot.pending} pendente(s)
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleSync}
            disabled={busy}
          >
            <RefreshCw className="size-4" aria-hidden />
            Sincronizar agora
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
