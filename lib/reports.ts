import { fieldCosts } from "@/lib/costs";
import { healthWithdrawalStatus } from "@/lib/health";
import { productivityScHa } from "@/lib/harvest";
import type {
  AnimalCategory,
  AnimalSex,
  LocalAnimal,
  LocalCostCenter,
  LocalFarm,
  LocalField,
  LocalFinanceAccount,
  LocalFinanceEntry,
  LocalHarvest,
  LocalHealthEvent,
  LocalItem,
  LocalLot,
  LocalStockMovement,
  LocalWarehouse,
  LocalWeighing,
} from "@/lib/offline/db";

export type ReportTable = {
  key: string;
  title: string;
  filename: string;
  headers: string[];
  rows: Array<Array<string | number | null>>;
};

const SEX_LABELS: Record<AnimalSex, string> = {
  male: "Macho",
  female: "Fêmea",
};

const CATEGORY_LABELS: Record<AnimalCategory, string> = {
  calf: "Bezerro",
  heifer: "Novilha",
  steer: "Garrote",
  bull: "Touro",
  cow: "Vaca",
  ox: "Boi",
};

const HEALTH_LABELS: Record<string, string> = {
  vaccination: "Vacinação",
  deworming: "Vermifugação",
  treatment: "Tratamento",
  other: "Outro",
};

export function numberBr(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return "—";
  return value.toLocaleString("pt-BR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

export function moneyBr(cents: number): string {
  if (!Number.isFinite(cents)) return "—";
  return (cents / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function dateOnlyBr(value: string | null | undefined): string {
  if (!value) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function dateTimeBr(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return dateOnlyBr(value);
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function csvCell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (
    text.includes(";") ||
    text.includes('"') ||
    text.includes("\n") ||
    text.includes("\r")
  ) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function toCsv(
  headers: string[],
  rows: Array<Array<string | number | null>>,
): string {
  return [headers, ...rows]
    .map((row) => row.map((cell) => csvCell(cell)).join(";"))
    .join("\r\n");
}

export function herdReport(input: {
  farms: LocalFarm[];
  lots: LocalLot[];
  animals: LocalAnimal[];
  weighings: LocalWeighing[];
}): ReportTable {
  const farmNames = new Map(input.farms.map((farm) => [farm.id, farm.name]));
  const lotNames = new Map(input.lots.map((lot) => [lot.id, lot.name]));
  const latest = new Map<string, LocalWeighing>();

  for (const weighing of input.weighings) {
    const current = latest.get(weighing.animal_id);
    if (!current || weighing.measured_at > current.measured_at) {
      latest.set(weighing.animal_id, weighing);
    }
  }

  const rows = [...input.animals]
    .sort(
      (a, b) =>
        (farmNames.get(a.farm_id) ?? "").localeCompare(
          farmNames.get(b.farm_id) ?? "",
          "pt-BR",
        ) ||
        a.tag.localeCompare(b.tag, "pt-BR"),
    )
    .map((animal) => {
      const weighing = latest.get(animal.id);
      return [
        farmNames.get(animal.farm_id) ?? "Fazenda",
        animal.lot_id ? lotNames.get(animal.lot_id) ?? "Lote" : "Sem lote",
        animal.tag,
        SEX_LABELS[animal.sex] ?? animal.sex,
        CATEGORY_LABELS[animal.category] ?? animal.category,
        dateOnlyBr(animal.birth_date),
        animal.status,
        weighing ? numberBr(Number(weighing.weight_kg), 1) : "—",
        weighing ? dateTimeBr(weighing.measured_at) : "—",
      ];
    });

  return {
    key: "herd",
    title: "Rebanho",
    filename: "rebanho.csv",
    headers: [
      "Fazenda",
      "Lote",
      "Brinco",
      "Sexo",
      "Categoria",
      "Nascimento",
      "Status",
      "Peso atual (kg)",
      "Última pesagem",
    ],
    rows,
  };
}

export function stockReport(input: {
  farms: LocalFarm[];
  warehouses: LocalWarehouse[];
  items: LocalItem[];
  movements: LocalStockMovement[];
}): ReportTable {
  const farmNames = new Map(input.farms.map((farm) => [farm.id, farm.name]));
  const warehouseById = new Map(
    input.warehouses.map((warehouse) => [warehouse.id, warehouse]),
  );
  const itemById = new Map(input.items.map((item) => [item.id, item]));
  const balances = new Map<string, number>();
  const lastCost = new Map<string, { cents: number; occurredAt: string }>();

  for (const movement of input.movements) {
    const quantity = Number(movement.quantity);
    if (!Number.isFinite(quantity)) continue;
    const key = `${movement.warehouse_id}:${movement.item_id}`;
    const signed =
      movement.kind === "out" || movement.kind === "transfer_out"
        ? -quantity
        : quantity;
    balances.set(key, (balances.get(key) ?? 0) + signed);

    if (movement.unit_cost_cents !== null) {
      const current = lastCost.get(movement.item_id);
      if (!current || movement.occurred_at > current.occurredAt) {
        lastCost.set(movement.item_id, {
          cents: movement.unit_cost_cents,
          occurredAt: movement.occurred_at,
        });
      }
    }
  }

  const rows = Array.from(balances.entries())
    .map(([key, balance]) => {
      const [warehouseId, itemId] = key.split(":");
      const warehouse = warehouseById.get(warehouseId);
      const item = itemById.get(itemId);
      if (!warehouse || !item) return null;
      const cost = lastCost.get(item.id)?.cents;
      const value = cost === undefined ? null : Math.round(balance * cost);

      return [
        farmNames.get(warehouse.farm_id) ?? "Fazenda",
        warehouse.name,
        item.name,
        item.unit,
        numberBr(balance, 3),
        item.min_stock ? numberBr(Number(item.min_stock), 3) : "—",
        cost === undefined ? "—" : moneyBr(cost),
        value === null ? "—" : moneyBr(value),
      ];
    })
    .filter((row): row is string[] => row !== null)
    .sort((a, b) => a[0].localeCompare(b[0], "pt-BR") || a[2].localeCompare(b[2], "pt-BR"));

  return {
    key: "stock",
    title: "Estoque",
    filename: "estoque.csv",
    headers: [
      "Fazenda",
      "Depósito",
      "Insumo",
      "Unidade",
      "Saldo",
      "Mínimo",
      "Custo unitário (R$)",
      "Valor estimado (R$)",
    ],
    rows,
  };
}

export function financeReport(input: {
  farms: LocalFarm[];
  centers: LocalCostCenter[];
  accounts: LocalFinanceAccount[];
  entries: LocalFinanceEntry[];
}): ReportTable {
  const farmNames = new Map(input.farms.map((farm) => [farm.id, farm.name]));
  const centerNames = new Map(
    input.centers.map((center) => [center.id, center.name]),
  );
  const accountNames = new Map(
    input.accounts.map((account) => [account.id, account.name]),
  );

  const rows = [...input.entries]
    .sort((a, b) => a.due_date.localeCompare(b.due_date))
    .map((entry) => [
      entry.farm_id ? farmNames.get(entry.farm_id) ?? "Fazenda" : "Organização",
      dateOnlyBr(entry.due_date),
      entry.kind === "receivable" ? "A receber" : "A pagar",
      entry.status === "paid"
        ? "Paga"
        : entry.status === "canceled"
          ? "Cancelada"
          : "Em aberto",
      entry.description,
      entry.category ?? "—",
      entry.cost_center_id
        ? centerNames.get(entry.cost_center_id) ?? "Centro"
        : "—",
      entry.account_id ? accountNames.get(entry.account_id) ?? "Conta" : "—",
      moneyBr(entry.amount_cents),
      entry.paid_at ? dateTimeBr(entry.paid_at) : "—",
    ]);

  return {
    key: "finance",
    title: "Financeiro",
    filename: "financeiro.csv",
    headers: [
      "Fazenda",
      "Vencimento",
      "Tipo",
      "Status",
      "Descrição",
      "Categoria",
      "Centro de custo",
      "Conta",
      "Valor (R$)",
      "Pago em",
    ],
    rows,
  };
}

export function harvestReport(input: {
  farms: LocalFarm[];
  fields: LocalField[];
  harvests: LocalHarvest[];
}): ReportTable {
  const farmNames = new Map(input.farms.map((farm) => [farm.id, farm.name]));
  const fieldNames = new Map(input.fields.map((field) => [field.id, field.name]));

  const rows = [...input.harvests]
    .sort((a, b) => b.harvested_at.localeCompare(a.harvested_at))
    .map((harvest) => {
      const productivity = productivityScHa(
        Number(harvest.quantity),
        harvest.unit,
        Number(harvest.area_ha),
      );
      return [
        farmNames.get(harvest.farm_id) ?? "Fazenda",
        fieldNames.get(harvest.field_id) ?? "Talhão",
        harvest.season_label,
        dateTimeBr(harvest.harvested_at),
        numberBr(Number(harvest.area_ha), 2),
        numberBr(Number(harvest.quantity), 3),
        harvest.unit,
        productivity === null ? "—" : numberBr(productivity, 1),
      ];
    });

  return {
    key: "harvest",
    title: "Colheita",
    filename: "colheita.csv",
    headers: [
      "Fazenda",
      "Talhão",
      "Safra",
      "Data",
      "Área (ha)",
      "Quantidade",
      "Unidade",
      "Produtividade (sc/ha)",
    ],
    rows,
  };
}

export function healthReport(input: {
  farms: LocalFarm[];
  lots: LocalLot[];
  animals: LocalAnimal[];
  events: LocalHealthEvent[];
  now?: number;
}): ReportTable {
  const farmNames = new Map(input.farms.map((farm) => [farm.id, farm.name]));
  const animalById = new Map(input.animals.map((animal) => [animal.id, animal]));
  const lotNames = new Map(input.lots.map((lot) => [lot.id, lot.name]));
  const now = input.now ?? Date.now();

  const rows = [...input.events]
    .sort((a, b) => b.applied_at.localeCompare(a.applied_at))
    .map((event) => {
      const animal = event.animal_id
        ? animalById.get(event.animal_id)
        : undefined;
      const status = healthWithdrawalStatus(
        event.applied_at,
        event.withdrawal_days,
        now,
      );
      const release = status.releaseAt;
      return [
        animal ? farmNames.get(animal.farm_id) ?? "Fazenda" : "Organização",
        animal?.tag ?? "—",
        animal?.lot_id ? lotNames.get(animal.lot_id) ?? "Lote" : "—",
        HEALTH_LABELS[event.kind] ?? event.kind,
        event.product,
        event.dose ?? "—",
        dateTimeBr(event.applied_at),
        String(event.withdrawal_days),
        release ? dateOnlyBr(release.toISOString()) : "—",
        status.under ? "Em carência" : "Liberado",
      ];
    });

  return {
    key: "health",
    title: "Sanidade",
    filename: "sanidade.csv",
    headers: [
      "Fazenda",
      "Animal",
      "Lote",
      "Tipo",
      "Produto",
      "Dose",
      "Aplicado em",
      "Carência (dias)",
      "Liberação",
      "Status",
    ],
    rows,
  };
}

export function costReport(input: {
  farms: LocalFarm[];
  fields: LocalField[];
  centers: LocalCostCenter[];
  entries: LocalFinanceEntry[];
}): ReportTable {
  const rows = fieldCosts(input).map((field) => [
    field.farmName,
    field.fieldName,
    numberBr(field.areaHa, 2),
    moneyBr(field.costCents),
    field.complete && field.costPerHaCents !== null
      ? moneyBr(field.costPerHaCents)
      : "—",
    field.complete ? "Completo" : "Incompleto",
  ]);

  return {
    key: "costs",
    title: "Custos por talhão",
    filename: "custos-talhao.csv",
    headers: [
      "Fazenda",
      "Talhão",
      "Área (ha)",
      "Custo (R$)",
      "Custo/ha (R$)",
      "Situação",
    ],
    rows,
  };
}
