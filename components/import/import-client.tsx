"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { ChangeEvent } from "react";
import { RefreshCw, Upload } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, Select, Textarea } from "@/components/ui/field";
import {
  getOfflineDb,
  type LocalFarm,
  type LocalField,
  type LocalItem,
  type LocalWarehouse,
} from "@/lib/offline/db";
import {
  isHeaderRow,
  normalizeCategory,
  normalizeSex,
  parseCsv,
  parseDecimal,
} from "@/lib/import";
import {
  recordAnimal,
  recordField,
  recordItem,
  recordStockMovement,
  syncNow,
} from "@/lib/offline/sync";

type ImportTab = "fields" | "animals" | "stock";

type Data = {
  farms: LocalFarm[];
  fields: LocalField[];
  items: LocalItem[];
  warehouses: LocalWarehouse[];
};

type ParsedValues = {
  name?: string;
  area?: number;
  tag?: string;
  sex?: string;
  category?: string;
  birth?: string | null;
  unit?: string;
  quantity?: number;
  cost?: number | null;
};

type ParsedRow = {
  raw: string[];
  valid: boolean;
  error?: string;
  values?: ParsedValues;
};

const TAB_LABELS: Record<ImportTab, string> = {
  fields: "Talhões",
  animals: "Animais",
  stock: "Estoque",
};

const TAB_EXAMPLES: Record<ImportTab, string> = {
  fields: "nome;area_ha\nTalhão 7;42,5",
  animals: "brinco;sexo;categoria;nascimento\n1042;fêmea;vaca;2021-03-10",
  stock: "insumo;unidade;quantidade;custo_unitario\nUreia 45%;kg;100;2,35",
};

const TAB_HEADERS: Record<ImportTab, string[]> = {
  fields: ["nome", "talhao", "talhão", "area", "area_ha"],
  animals: ["brinco", "tag", "sexo", "categoria", "nascimento"],
  stock: ["insumo", "item", "unidade", "quantidade", "custo", "custo_unitario"],
};

export function ImportClient() {
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<ImportTab>("fields");
  const [text, setText] = useState("");
  const [farmId, setFarmId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const db = getOfflineDb();
    const [farms, fields, items, warehouses] = await Promise.all([
      db.farms.orderBy("name").toArray(),
      db.fields.toArray(),
      db.items.orderBy("name").toArray(),
      db.warehouses.orderBy("name").toArray(),
    ]);

    setData({ farms, fields, items, warehouses });
    setFarmId((current) => current || farms[0]?.id || "");
    setWarehouseId((current) => current || warehouses[0]?.id || "");
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const parsed = useMemo<ParsedRow[]>(() => {
    if (!text.trim()) return [];
    const rows = parseCsv(text);
    const body =
      rows.length > 0 && isHeaderRow(rows[0], TAB_HEADERS[tab])
        ? rows.slice(1)
        : rows;

    return body.map((raw) => {
      if (tab === "fields") {
        const name = raw[0] ?? "";
        const area = parseDecimal(raw[1] ?? "");
        if (!name) return { raw, valid: false, error: "nome vazio" };
        if (area === null || area <= 0) {
          return { raw, valid: false, error: "área inválida" };
        }
        return { raw, valid: true, values: { name, area } };
      }

      if (tab === "animals") {
        const tag = raw[0] ?? "";
        const sex = normalizeSex(raw[1] ?? "");
        const category = normalizeCategory(raw[2] ?? "");
        const birth = (raw[3] ?? "").trim();

        if (!tag) return { raw, valid: false, error: "brinco vazio" };
        if (!sex) return { raw, valid: false, error: "sexo inválido" };
        if (!category) return { raw, valid: false, error: "categoria inválida" };
        if (birth && !/^\d{4}-\d{2}-\d{2}$/.test(birth)) {
          return { raw, valid: false, error: "nascimento inválido" };
        }
        return {
          raw,
          valid: true,
          values: { tag, sex, category, birth: birth || null },
        };
      }

      const name = raw[0] ?? "";
      const unit = (raw[1] ?? "").trim() || "un";
      const quantity = parseDecimal(raw[2] ?? "");
      const costRaw = (raw[3] ?? "").trim();
      const cost = costRaw ? parseDecimal(costRaw) : null;

      if (!name) return { raw, valid: false, error: "insumo vazio" };
      if (quantity === null || quantity <= 0) {
        return { raw, valid: false, error: "quantidade inválida" };
      }
      if (costRaw && (cost === null || cost < 0)) {
        return { raw, valid: false, error: "custo inválido" };
      }
      return {
        raw,
        valid: true,
        values: { name, unit, quantity, cost },
      };
    });
  }, [text, tab]);

  const validRows = parsed.filter((row) => row.valid);
  const invalidRows = parsed.filter((row) => !row.valid);

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const content = await file.text();
    setFileName(file.name);
    setText(content);
    setMessage(null);
    setError(null);
  }

  async function handleImport() {
    if (!data || validRows.length === 0) return;
    if (validRows.length > 300) {
      setError("Importe no máximo 300 linhas por vez.");
      return;
    }

    const farm = data.farms.find((candidate) => candidate.id === farmId);
    const warehouse = data.warehouses.find(
      (candidate) => candidate.id === warehouseId,
    );

    if (tab !== "stock" && !farm) {
      setError("Escolha a fazenda.");
      return;
    }
    if (tab === "stock" && !warehouse) {
      setError("Escolha o depósito de destino.");
      return;
    }

    setBusy(true);
    setMessage(null);
    setError(null);

    let imported = 0;
    let skipped = 0;

    try {
      if (tab === "fields" && farm) {
        const existing = new Set(
          data.fields
            .filter((field) => field.farm_id === farm.id)
            .map((field) => field.name.toLowerCase()),
        );

        for (const row of validRows) {
          const name = String(row.values?.name ?? "");
          const area = Number(row.values?.area ?? 0);
          if (!name || existing.has(name.toLowerCase())) {
            skipped += 1;
            continue;
          }
          await recordField({ farmId: farm.id, name, areaHa: area });
          existing.add(name.toLowerCase());
          imported += 1;
        }
      }

      if (tab === "animals" && farm) {
        const localTags = new Set<string>();
        const db = getOfflineDb();
        const animals = await db.animals
          .where("farm_id")
          .equals(farm.id)
          .toArray();
        for (const animal of animals) {
          localTags.add(animal.tag.toLowerCase());
        }

        for (const row of validRows) {
          const tag = String(row.values?.tag ?? "");
          if (!tag || localTags.has(tag.toLowerCase())) {
            skipped += 1;
            continue;
          }
          await recordAnimal({
            farmId: farm.id,
            tag,
            sex: row.values?.sex as "male" | "female",
            category: row.values?.category as
              | "calf"
              | "heifer"
              | "steer"
              | "bull"
              | "cow"
              | "ox",
            birthDate: (row.values?.birth as string | null) ?? null,
          });
          localTags.add(tag.toLowerCase());
          imported += 1;
        }
      }

      if (tab === "stock" && warehouse) {
        const items = new Map(
          data.items.map((item) => [item.name.toLowerCase(), item.id]),
        );

        for (const row of validRows) {
          const name = String(row.values?.name ?? "");
          const unit = String(row.values?.unit ?? "un");
          const quantity = Number(row.values?.quantity ?? 0);
          const cost =
            row.values?.cost === null || row.values?.cost === undefined
              ? null
              : Number(row.values.cost);

          let itemId = items.get(name.toLowerCase());
          if (!itemId) {
            itemId = await recordItem({ name, unit });
            items.set(name.toLowerCase(), itemId);
          }

          await recordStockMovement({
            farmId: warehouse.farm_id,
            warehouseId: warehouse.id,
            itemId,
            quantity,
            kind: "in",
            unitCostCents:
              cost === null ? null : Math.max(0, Math.round(cost * 100)),
            reason: "Importação",
          });
          imported += 1;
        }
      }

      setMessage(
        `Importação concluída: ${imported} registro(s), ${skipped} ignorado(s).`,
      );
      await load();
      void syncNow();
    } catch {
      setError("A importação foi interrompida. Verifique a fila de sincronização.");
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted">
          Preparando a importação…
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Escolha o que importar</CardTitle>
          <CardDescription>
            CSV separado por ponto e vírgula ou vírgula. A primeira linha pode
            ser cabeçalho.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(["fields", "animals", "stock"] as ImportTab[]).map((option) => (
              <Button
                key={option}
                type="button"
                size="sm"
                variant={tab === option ? "primary" : "secondary"}
                onClick={() => {
                  setTab(option);
                  setText("");
                  setFileName(null);
                  setMessage(null);
                  setError(null);
                }}
              >
                {TAB_LABELS[option]}
              </Button>
            ))}
          </div>

          <div className="rounded-lg border border-line bg-canvas p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-muted">
              Colunas esperadas
            </p>
            <pre className="mt-1 overflow-x-auto text-xs">
              {TAB_EXAMPLES[tab]}
            </pre>
          </div>

          {tab !== "stock" ? (
            <Field label="Fazenda" htmlFor="importFarm" required>
              <Select
                id="importFarm"
                value={farmId}
                onChange={(event) => setFarmId(event.target.value)}
              >
                {data.farms.map((farm) => (
                  <option key={farm.id} value={farm.id}>
                    {farm.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <Field label="Depósito de destino" htmlFor="importWarehouse" required>
              <Select
                id="importWarehouse"
                value={warehouseId}
                onChange={(event) => setWarehouseId(event.target.value)}
              >
                {data.warehouses.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>
                    {warehouse.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}

          <Field label="Arquivo CSV" htmlFor="importFile">
            <input
              id="importFile"
              type="file"
              accept=".csv,text/csv"
              onChange={handleFile}
              className="block w-full text-sm text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-brand-700 file:px-3 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-brand-800"
            />
          </Field>

          <Field
            label="Ou cole o conteúdo"
            htmlFor="importText"
            hint={fileName ? `Arquivo: ${fileName}` : undefined}
          >
            <Textarea
              id="importText"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setMessage(null);
                setError(null);
              }}
              placeholder={TAB_EXAMPLES[tab]}
              className="min-h-32 font-mono text-xs"
            />
          </Field>

          {parsed.length > 0 ? (
            <div className="rounded-lg border border-line bg-surface p-3">
              <p className="text-sm">
                {validRows.length} linha(s) válida(s)
                {invalidRows.length > 0
                  ? ` · ${invalidRows.length} com erro`
                  : ""}
              </p>
              {invalidRows.length > 0 ? (
                <ul className="mt-2 space-y-1 text-xs text-red-700">
                  {invalidRows.slice(0, 5).map((row, index) => (
                    <li key={index}>
                      Linha {index + 1}: {row.error}
                    </li>
                  ))}
                </ul>
              ) : null}

              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[420px] text-left text-xs">
                  <tbody className="divide-y divide-line">
                    {parsed.slice(0, 5).map((row, index) => (
                      <tr key={index}>
                        <td className="py-1 pr-2 text-muted">
                          {row.valid ? "ok" : "erro"}
                        </td>
                        <td className="py-1 font-mono">
                          {row.raw.join(" | ")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {error ? <Alert tone="error">{error}</Alert> : null}
          {message ? <Alert tone="success">{message}</Alert> : null}

          <Button
            type="button"
            onClick={handleImport}
            disabled={busy || validRows.length === 0 || invalidRows.length > 0}
          >
            <Upload className="size-4" aria-hidden />
            {busy
              ? "Importando…"
              : `Importar ${validRows.length || ""} registro(s)`}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex items-center gap-2 pt-5 text-xs text-muted">
          <RefreshCw className="size-3.5" aria-hidden />
          Os registros entram na fila offline e sincronizam automaticamente.
        </CardContent>
      </Card>
    </div>
  );
}
