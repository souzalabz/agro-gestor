import assert from "node:assert/strict";
import test from "node:test";
import {
  costReport,
  csvCell,
  financeReport,
  harvestReport,
  healthReport,
  herdReport,
  stockReport,
  toCsv,
} from "../lib/reports";
import type {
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
} from "../lib/offline/db";

const farm: LocalFarm = {
  id: "farm1",
  name: "Fazenda 1",
  city: null,
  state: null,
  total_area_ha: "10",
};

test("relatórios: CSV escapa separador, aspas e quebra de linha", () => {
  assert.equal(csvCell("simples"), "simples");
  assert.equal(csvCell("a;b"), '"a;b"');
  assert.equal(csvCell('a"b'), '"a""b"');
  assert.equal(csvCell("a\nb"), '"a\nb"');
  assert.equal(
    toCsv(["A", "B"], [["x;y", 1]]),
    'A;B\r\n"x;y";1',
  );
});

test("relatórios: rebanho usa a pesagem mais recente", () => {
  const lots: LocalLot[] = [{ id: "lot1", farm_id: "farm1", name: "Lote 1" }];
  const animals: LocalAnimal[] = [
    {
      id: "a1",
      farm_id: "farm1",
      lot_id: "lot1",
      tag: "A1",
      sex: "female",
      category: "cow",
      birth_date: "2021-03-10",
      status: "active",
      row_version: 1,
    },
  ];
  const weighings: LocalWeighing[] = [
    {
      id: "w1",
      farm_id: "farm1",
      animal_id: "a1",
      weight_kg: "400",
      measured_at: "2026-10-01T12:00:00.000Z",
    },
    {
      id: "w2",
      farm_id: "farm1",
      animal_id: "a1",
      weight_kg: "420",
      measured_at: "2026-11-01T12:00:00.000Z",
    },
  ];

  const report = herdReport({
    farms: [farm],
    lots,
    animals,
    weighings,
  });
  assert.equal(report.filename, "rebanho.csv");
  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0][2], "A1");
  assert.equal(report.rows[0][5], "10/03/2021");
  assert.equal(report.rows[0][7], "420");
});

test("relatórios: estoque calcula saldo e valor pela última entrada", () => {
  const warehouses: LocalWarehouse[] = [
    { id: "w1", farm_id: "farm1", name: "Galpão" },
  ];
  const items: LocalItem[] = [
    {
      id: "i1",
      name: "Ureia",
      unit: "kg",
      kind: "input",
      min_stock: "20",
    },
  ];
  const base: LocalStockMovement = {
    id: "m",
    farm_id: "farm1",
    warehouse_id: "w1",
    item_id: "i1",
    kind: "in",
    quantity: "0",
    occurred_at: "2026-11-01T12:00:00.000Z",
    reason: null,
    unit_cost_cents: null,
  };
  const movements: LocalStockMovement[] = [
    { ...base, id: "m1", quantity: "10", unit_cost_cents: 235 },
    { ...base, id: "m2", kind: "out", quantity: "3" },
    {
      ...base,
      id: "m3",
      quantity: "5",
      unit_cost_cents: 250,
      occurred_at: "2026-11-02T12:00:00.000Z",
    },
  ];

  const report = stockReport({
    farms: [farm],
    warehouses,
    items,
    movements,
  });
  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0][4], "12");
  assert.equal(report.rows[0][6], "2,50");
  assert.equal(report.rows[0][7], "30,00");
});

test("relatórios: financeiro, colheita, sanidade e custo", () => {
  const fields: LocalField[] = [
    { id: "f1", farm_id: "farm1", name: "Talhão 1", area_ha: "10" },
  ];
  const centers: LocalCostCenter[] = [
    {
      id: "c1",
      name: "Lavoura",
      farm_id: "farm1",
      field_id: "f1",
      lot_id: null,
      season_label: "Soja 25/26",
      kind: "field",
    },
  ];
  const accounts: LocalFinanceAccount[] = [
    {
      id: "acc1",
      name: "Conta",
      kind: "bank",
      opening_balance_cents: 0,
      is_active: true,
    },
  ];
  const entry: LocalFinanceEntry = {
    id: "e1",
    farm_id: "farm1",
    cost_center_id: "c1",
    account_id: "acc1",
    kind: "payable",
    status: "open",
    description: "Adubo",
    amount_cents: 150000,
    due_date: "2026-12-10",
    paid_at: null,
    category: "Insumos",
    notes: null,
  };

  const finance = financeReport({
    farms: [farm],
    centers,
    accounts,
    entries: [entry],
  });
  assert.equal(finance.rows[0][1], "10/12/2026");
  assert.equal(finance.rows[0][2], "A pagar");
  assert.equal(finance.rows[0][8], "1.500,00");

  const harvests: LocalHarvest[] = [
    {
      id: "h1",
      farm_id: "farm1",
      field_id: "f1",
      season_label: "Soja 25/26",
      harvested_at: "2026-03-01T12:00:00.000Z",
      area_ha: "42.5",
      quantity: "1200",
      unit: "sc",
      notes: null,
    },
  ];
  const harvest = harvestReport({
    farms: [farm],
    fields,
    harvests,
  });
  assert.equal(harvest.rows[0][7], "28,2");

  const events: LocalHealthEvent[] = [
    {
      id: "he1",
      farm_id: "farm1",
      animal_id: null,
      lot_id: null,
      kind: "treatment",
      product: "Antibiótico",
      dose: "10 ml",
      applied_at: "2026-11-18T12:00:00.000Z",
      withdrawal_days: 5,
      notes: null,
    },
  ];
  const health = healthReport({
    farms: [farm],
    lots: [],
    animals: [],
    events,
    now: new Date("2026-11-19T12:00:00.000Z").getTime(),
  });
  assert.equal(health.rows[0][3], "Tratamento");
  assert.equal(health.rows[0][8], "23/11/2026");
  assert.equal(health.rows[0][9], "Em carência");

  const costs = costReport({
    farms: [farm],
    fields,
    centers,
    entries: [entry],
  });
  assert.equal(costs.rows[0][3], "1.500,00");
  assert.equal(costs.rows[0][4], "150,00");
  assert.equal(costs.rows[0][5], "Completo");
});
