import assert from "node:assert/strict";
import test from "node:test";
import { gmdBetween } from "../lib/herd";
import { healthReleaseDate, healthWithdrawalStatus } from "../lib/health";
import {
  farmCosts,
  fieldCosts,
  lotCosts,
  unallocatedCostCents,
} from "../lib/costs";
import {
  activeWithdrawals,
  seasonSummaries,
  staleWeighingAnimals,
  stockAlerts,
} from "../lib/dashboard";
import { fleetSummary, machineSummary } from "../lib/fleet";
import {
  accrualJournal,
  cashJournal,
  filterJournalByMonth,
  journalMonthOptions,
  journalTotals,
} from "../lib/accounting";
import {
  dueVaccinations,
  vaccinationStatuses,
} from "../lib/vaccination";
import {
  advanceReportDate,
  dueReportSchedules,
  reportScheduleDue,
} from "../lib/report-schedule";
import {
  annualSavingsCents,
  cyclePriceCents,
  planFits,
  recommendPlan,
  type RecommendationPlan,
} from "../lib/plan-recommendation";
import {
  parsePlanLimits,
  planModulesLabel,
  planStatusLabel,
  usagePercent,
} from "../lib/plans";
import {
  alertsWhatsAppMessage,
  inviteWhatsAppMessage,
  normalizeWhatsAppPhone,
  whatsappLink,
} from "../lib/whatsapp";
import {
  dayLabel,
  formatRain,
  formatTemperature,
  weatherCacheKey,
  weatherKind,
  weatherLabel,
} from "../lib/weather";
import { filterSearch, normalizeSearch, type SearchEntry } from "../lib/search";
import {
  marginByActivity,
  marginByLot,
  marginBySeason,
} from "../lib/margin";
import {
  cashFlowByMonth,
  cashPosition,
  formatCents,
  formatDueDate,
  formatMonth,
  isOverdue,
  localToday,
  projectedBalance,
  summarizeFinance,
} from "../lib/finance";
import {
  parseOfx,
  parseOfxAmount,
  parseOfxDate,
} from "../lib/ofx";
import type {
  LocalAnimal,
  LocalCarcassYield,
  LocalCostCenter,
  LocalFarm,
  LocalField,
  LocalFinanceAccount,
  LocalFinanceEntry,
  LocalHarvest,
  LocalHealthEvent,
  LocalHealthSchedule,
  LocalItem,
  LocalLot,
  LocalMachine,
  LocalMachineLog,
  LocalReportSchedule,
  LocalStockMovement,
  LocalWeighing,
} from "../lib/offline/db";
import { productivityScHa, toSacas } from "../lib/harvest";
import {
  isHeaderRow,
  normalizeCategory,
  normalizeSex,
  parseCsv,
  parseDecimal,
} from "../lib/import";
import { hashPassword, verifyPassword } from "../lib/password";
import {
  createSessionToken,
  hashToken,
  isSessionExpired,
} from "../lib/session";

test("senha: hash scrypt e verificação", async () => {
  const hash = await hashPassword("senha-forte-123");

  assert.match(hash, /^scrypt\$32768\$8\$1\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.equal(await verifyPassword("senha-forte-123", hash), true);
  assert.equal(await verifyPassword("senha-errada", hash), false);
});

test("senha: salt único por hash", async () => {
  const [a, b] = await Promise.all([
    hashPassword("mesma-senha-123"),
    hashPassword("mesma-senha-123"),
  ]);

  assert.notEqual(a, b);
  assert.equal(await verifyPassword("mesma-senha-123", a), true);
  assert.equal(await verifyPassword("mesma-senha-123", b), true);
});

test("senha: formato inválido não autentica", async () => {
  assert.equal(await verifyPassword("x", "lixo"), false);
  assert.equal(await verifyPassword("x", "scrypt$1$2$3$4"), false);
});

test("sessão: expira por tempo absoluto e por inatividade", () => {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;

  assert.equal(
    isSessionExpired(new Date(now + day), new Date(now), now),
    false,
  );
  assert.equal(
    isSessionExpired(new Date(now - day), new Date(now), now),
    true,
  );
  assert.equal(
    isSessionExpired(new Date(now + 30 * day), new Date(now - 15 * day), now),
    true,
  );
});

test("sessão: token opaco e hash determinístico", () => {
  const token = createSessionToken();

  assert.ok(token.length >= 40);
  assert.notEqual(token, createSessionToken());
  assert.equal(hashToken(token), hashToken(token));
  assert.notEqual(hashToken(token), hashToken(createSessionToken()));
  assert.match(hashToken(token), /^[0-9a-f]{64}$/);
});

test("GMD: calcula ganho diário entre pesagens", () => {
  const start = new Date("2026-01-01T12:00:00Z");
  const end = new Date("2026-01-31T12:00:00Z");

  assert.equal(
    gmdBetween(330, end.toISOString(), 300, start.toISOString()),
    1,
  );
  assert.equal(
    gmdBetween(300, end.toISOString(), 330, start.toISOString()),
    -1,
  );
});

test("GMD: não calcula no mesmo dia ou sem histórico", () => {
  const start = new Date("2026-01-01T08:00:00Z");
  const sameDay = new Date("2026-01-01T18:00:00Z");

  assert.equal(
    gmdBetween(320, sameDay.toISOString(), 310, start.toISOString()),
    null,
  );
  assert.equal(gmdBetween(320, sameDay.toISOString(), null, null), null);
  assert.equal(gmdBetween(null, null, 300, start.toISOString()), null);
});

test("carência: calcula data de liberação e estado", () => {
  const applied = "2026-01-01T12:00:00.000Z";
  const release = healthReleaseDate(applied, 30);

  assert.ok(release);
  const days =
    (release.getTime() - new Date(applied).getTime()) / 86_400_000;
  assert.equal(Math.round(days), 30);

  const during = healthWithdrawalStatus(
    applied,
    30,
    new Date("2026-01-15T12:00:00Z").getTime(),
  );
  assert.equal(during.under, true);

  const after = healthWithdrawalStatus(
    applied,
    30,
    new Date("2026-02-15T12:00:00Z").getTime(),
  );
  assert.equal(after.under, false);

  assert.equal(healthReleaseDate(applied, 0), null);
});

test("colheita: converte unidades e calcula sc/ha", () => {
  assert.equal(toSacas(1200, "sc"), 1200);
  assert.equal(toSacas(60_000, "kg"), 1000);
  assert.equal(toSacas(60, "t"), 1000);

  assert.equal(productivityScHa(1200, "sc", 40), 30);
  assert.equal(productivityScHa(60_000, "kg", 40), 25);
  assert.equal(productivityScHa(1200, "sc", 0), null);
});

test("importação: CSV, números e vocabulário do campo", () => {
  const rows = parseCsv('nome;area_ha\n"Talhão 1";42,5\nTalhão 2;10');
  assert.equal(rows.length, 3);
  assert.equal(rows[1][0], "Talhão 1");
  assert.equal(parseDecimal("42,5"), 42.5);
  assert.equal(parseDecimal("1.200,5"), 1200.5);
  assert.equal(parseDecimal("10"), 10);
  assert.equal(parseDecimal("abc"), null);

  assert.equal(normalizeSex("Fêmea"), "female");
  assert.equal(normalizeSex("M"), "male");
  assert.equal(normalizeSex("x"), null);

  assert.equal(normalizeCategory("Novilha"), "heifer");
  assert.equal(normalizeCategory("boi"), "ox");
  assert.equal(normalizeCategory("x"), null);

  assert.equal(isHeaderRow(["Nome", "Área"], ["nome", "area"]), true);
  assert.equal(isHeaderRow(["Talhão 1", "42"], ["nome", "area"]), false);
});

test("financeiro: formata valores, vencimento e resume contas", () => {
  assert.ok(formatCents(150000).includes("1.500,00"));
  assert.equal(formatDueDate("2026-12-10"), "10/12/2026");
  assert.equal(formatDueDate("2026-12-10T12:00:00Z"), "10/12/2026");
  assert.equal(formatDueDate(""), "—");
  assert.equal(localToday(new Date(2026, 10, 18, 23, 30)), "2026-11-18");

  assert.equal(isOverdue("2026-12-01", "open", "2026-12-10"), true);
  assert.equal(isOverdue("2026-12-01", "paid", "2026-12-10"), false);
  assert.equal(isOverdue("2026-12-20", "open", "2026-12-10"), false);

  const base: LocalFinanceEntry = {
    id: "base",
    farm_id: null,
    cost_center_id: null,
    account_id: null,
    kind: "payable",
    status: "open",
    description: "Conta",
    amount_cents: 0,
    due_date: "2026-12-10",
    paid_at: null,
    category: null,
    notes: null,
  };

  const entries: LocalFinanceEntry[] = [
    {
      ...base,
      id: "1",
      kind: "payable",
      amount_cents: 10000,
      due_date: "2026-12-01",
    },
    {
      ...base,
      id: "2",
      kind: "receivable",
      amount_cents: 25000,
      due_date: "2026-12-20",
    },
    {
      ...base,
      id: "3",
      kind: "payable",
      status: "paid",
      amount_cents: 5000,
      due_date: "2026-11-01",
    },
    {
      ...base,
      id: "4",
      kind: "receivable",
      status: "paid",
      amount_cents: 30000,
      due_date: "2026-11-05",
    },
  ];

  const summary = summarizeFinance(entries, "2026-12-10");
  assert.equal(summary.openPayableCents, 10000);
  assert.equal(summary.openReceivableCents, 25000);
  assert.equal(summary.overdueCents, 10000);
  assert.equal(summary.paidBalanceCents, 25000);
});

test("financeiro: fluxo de caixa realizado e projetado", () => {
  const account: LocalFinanceAccount = {
    id: "account",
    name: "Conta",
    kind: "bank",
    opening_balance_cents: 100000,
    is_active: true,
  };

  const base: LocalFinanceEntry = {
    id: "base",
    farm_id: null,
    cost_center_id: null,
    account_id: null,
    kind: "payable",
    status: "open",
    description: "Conta",
    amount_cents: 0,
    due_date: "2026-11-18",
    paid_at: null,
    category: null,
    notes: null,
  };

  const entries: LocalFinanceEntry[] = [
    {
      ...base,
      id: "pago-out",
      status: "paid",
      kind: "payable",
      amount_cents: 5000,
      due_date: "2026-11-05",
      paid_at: "2026-11-05T12:00:00.000Z",
    },
    {
      ...base,
      id: "pago-in",
      status: "paid",
      kind: "receivable",
      amount_cents: 3000,
      due_date: "2026-11-10",
      paid_at: "2026-11-10T12:00:00.000Z",
    },
    {
      ...base,
      id: "outubro",
      status: "paid",
      kind: "receivable",
      amount_cents: 1000,
      due_date: "2026-10-10",
      paid_at: "2026-10-10T12:00:00.000Z",
    },
    {
      ...base,
      id: "aberto-nov",
      kind: "payable",
      amount_cents: 2000,
      due_date: "2026-11-20",
    },
    {
      ...base,
      id: "aberto-dez",
      kind: "receivable",
      amount_cents: 7000,
      due_date: "2026-12-15",
    },
    {
      ...base,
      id: "cancelada",
      status: "canceled",
      kind: "receivable",
      amount_cents: 9000,
      due_date: "2026-12-01",
    },
  ];

  const today = new Date(2026, 10, 18);
  const flow = cashFlowByMonth(entries, {
    pastMonths: 1,
    futureMonths: 1,
    today,
  });

  assert.deepEqual(
    flow.map((month) => month.month),
    ["2026-10", "2026-11", "2026-12"],
  );
  assert.equal(flow[0].realizedInCents, 1000);
  assert.equal(flow[1].realizedInCents, 3000);
  assert.equal(flow[1].realizedOutCents, 5000);
  assert.equal(flow[1].projectedOutCents, 2000);
  assert.equal(flow[2].projectedInCents, 7000);
  assert.equal(flow[2].projectedOutCents, 0);

  assert.equal(cashPosition([account], entries), 99000);
  assert.equal(
    projectedBalance([account], entries, { days: 30, today }),
    104000,
  );
  assert.equal(formatMonth("2026-11"), "nov/2026");
});

test("custos: rateia por talhão e separa estrutura e lote", () => {
  const farms: LocalFarm[] = [
    {
      id: "farm1",
      name: "Fazenda 1",
      city: null,
      state: null,
      total_area_ha: null,
    },
  ];
  const fields: LocalField[] = [
    { id: "fieldA", farm_id: "farm1", name: "Talhão A", area_ha: "10" },
    { id: "fieldB", farm_id: "farm1", name: "Talhão B", area_ha: "0" },
  ];
  const lots: LocalLot[] = [
    { id: "lot1", farm_id: "farm1", name: "Lote 1" },
  ];
  const centers: LocalCostCenter[] = [
    {
      id: "cA",
      name: "Soja A",
      farm_id: "farm1",
      field_id: "fieldA",
      lot_id: null,
      season_label: null,
      kind: "field",
    },
    {
      id: "cB",
      name: "Soja B",
      farm_id: "farm1",
      field_id: "fieldB",
      lot_id: null,
      season_label: null,
      kind: "field",
    },
    {
      id: "cFarm",
      name: "Estrutura",
      farm_id: "farm1",
      field_id: null,
      lot_id: null,
      season_label: null,
      kind: "general",
    },
    {
      id: "cLot",
      name: "Engorda",
      farm_id: "farm1",
      field_id: null,
      lot_id: "lot1",
      season_label: null,
      kind: "lot",
    },
    {
      id: "cOrg",
      name: "Organização",
      farm_id: null,
      field_id: null,
      lot_id: null,
      season_label: null,
      kind: "general",
    },
  ];

  const base: LocalFinanceEntry = {
    id: "base",
    farm_id: null,
    cost_center_id: null,
    account_id: null,
    kind: "payable",
    status: "open",
    description: "Conta",
    amount_cents: 0,
    due_date: "2026-11-30",
    paid_at: null,
    category: null,
    notes: null,
  };

  const entries: LocalFinanceEntry[] = [
    {
      ...base,
      id: "a-pago",
      farm_id: "farm1",
      cost_center_id: "cA",
      status: "paid",
      amount_cents: 10000,
      paid_at: "2026-11-05T12:00:00.000Z",
    },
    {
      ...base,
      id: "a-aberto",
      farm_id: "farm1",
      cost_center_id: "cA",
      amount_cents: 5000,
    },
    {
      ...base,
      id: "receber",
      farm_id: "farm1",
      cost_center_id: "cA",
      kind: "receivable",
      amount_cents: 9999,
    },
    {
      ...base,
      id: "cancelada",
      farm_id: "farm1",
      cost_center_id: "cA",
      status: "canceled",
      amount_cents: 777,
    },
    {
      ...base,
      id: "b-sem-area",
      farm_id: "farm1",
      cost_center_id: "cB",
      amount_cents: 4000,
    },
    {
      ...base,
      id: "estrutura",
      cost_center_id: "cFarm",
      amount_cents: 2000,
    },
    {
      ...base,
      id: "fazenda-sem-centro",
      farm_id: "farm1",
      amount_cents: 1000,
    },
    {
      ...base,
      id: "lote",
      farm_id: "farm1",
      cost_center_id: "cLot",
      amount_cents: 800,
    },
    {
      ...base,
      id: "organizacao",
      cost_center_id: "cOrg",
      amount_cents: 3000,
    },
  ];

  const byField = fieldCosts({ farms, fields, centers, entries });
  const fieldA = byField.find((field) => field.fieldId === "fieldA");
  const fieldB = byField.find((field) => field.fieldId === "fieldB");
  assert.ok(fieldA);
  assert.ok(fieldB);
  assert.equal(fieldA.costCents, 15000);
  assert.equal(fieldA.costPerHaCents, 1500);
  assert.equal(fieldA.complete, true);
  assert.equal(fieldB.costCents, 4000);
  assert.equal(fieldB.costPerHaCents, null);
  assert.equal(fieldB.complete, false);

  const byFarm = farmCosts({ farms, fields, lots, centers, entries });
  assert.equal(byFarm.length, 1);
  assert.equal(byFarm[0].areaHa, 10);
  assert.equal(byFarm[0].fieldCostCents, 19000);
  assert.equal(byFarm[0].overheadCents, 3000);
  assert.equal(byFarm[0].lotCostCents, 800);
  assert.equal(byFarm[0].totalCents, 22000);
  assert.equal(byFarm[0].costPerHaCents, 2200);
  assert.equal(byFarm[0].complete, true);

  assert.equal(unallocatedCostCents(entries, centers), 3000);
});

test("custos: converte peso vivo em arrobas e custo por arroba", () => {
  const farms: LocalFarm[] = [
    {
      id: "farm1",
      name: "Fazenda 1",
      city: null,
      state: null,
      total_area_ha: null,
    },
  ];
  const lots: LocalLot[] = [
    { id: "lot1", farm_id: "farm1", name: "Engorda" },
    { id: "lot2", farm_id: "farm1", name: "Recria" },
  ];
  const animals: LocalAnimal[] = [
    {
      id: "a1",
      farm_id: "farm1",
      lot_id: "lot1",
      tag: "A1",
      sex: "female",
      category: "cow",
      birth_date: null,
      status: "active",
      row_version: 1,
    },
    {
      id: "a2",
      farm_id: "farm1",
      lot_id: "lot1",
      tag: "A2",
      sex: "female",
      category: "heifer",
      birth_date: null,
      status: "active",
      row_version: 1,
    },
    {
      id: "a3",
      farm_id: "farm1",
      lot_id: "lot2",
      tag: "A3",
      sex: "male",
      category: "steer",
      birth_date: null,
      status: "active",
      row_version: 1,
    },
  ];
  const weighings: LocalWeighing[] = [
    {
      id: "w1",
      farm_id: "farm1",
      animal_id: "a1",
      weight_kg: "500",
      measured_at: "2026-11-01T12:00:00.000Z",
    },
    {
      id: "w2",
      farm_id: "farm1",
      animal_id: "a1",
      weight_kg: "480",
      measured_at: "2026-10-01T12:00:00.000Z",
    },
    {
      id: "w3",
      farm_id: "farm1",
      animal_id: "a2",
      weight_kg: "300",
      measured_at: "2026-11-01T12:00:00.000Z",
    },
  ];
  const yields: LocalCarcassYield[] = [
    { id: "y1", category: "cow", yield_percent: 52 },
    { id: "y2", category: "heifer", yield_percent: 50 },
    { id: "y3", category: "steer", yield_percent: 50 },
  ];
  const centers: LocalCostCenter[] = [
    {
      id: "cLot1",
      name: "Engorda",
      farm_id: "farm1",
      field_id: null,
      lot_id: "lot1",
      season_label: null,
      kind: "lot",
    },
    {
      id: "cLot2",
      name: "Recria",
      farm_id: "farm1",
      field_id: null,
      lot_id: "lot2",
      season_label: null,
      kind: "lot",
    },
  ];
  const base: LocalFinanceEntry = {
    id: "base",
    farm_id: "farm1",
    cost_center_id: null,
    account_id: null,
    kind: "payable",
    status: "open",
    description: "Conta",
    amount_cents: 0,
    due_date: "2026-11-30",
    paid_at: null,
    category: null,
    notes: null,
  };
  const entries: LocalFinanceEntry[] = [
    { ...base, id: "e1", cost_center_id: "cLot1", amount_cents: 15000 },
    { ...base, id: "e2", cost_center_id: "cLot2", amount_cents: 8000 },
  ];

  const result = lotCosts({
    farms,
    lots,
    animals,
    weighings,
    centers,
    entries,
    yields,
  });
  const lot1 = result.find((lot) => lot.lotId === "lot1");
  const lot2 = result.find((lot) => lot.lotId === "lot2");
  assert.ok(lot1);
  assert.ok(lot2);

  assert.equal(lot1.headCount, 2);
  assert.equal(lot1.liveWeightKg, 800);
  assert.equal(lot1.arrobas, 27.33);
  assert.equal(lot1.costCents, 15000);
  assert.equal(lot1.costPerArrobaCents, 549);
  assert.equal(lot1.complete, true);

  assert.equal(lot2.headCount, 1);
  assert.equal(lot2.missingWeighings, 1);
  assert.equal(lot2.costPerArrobaCents, null);
  assert.equal(lot2.complete, false);
});

test("OFX: lê SGML e XML, datas e valores", () => {
  const sgml = `
    <OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
    <STMTTRN>
      <TRNTYPE>DEBIT
      <DTPOSTED>20261101120000[-3:BRT]
      <TRNAMT>-1500.00
      <FITID>ABC123
      <MEMO>Adubo &amp; corretivo
    </STMTTRN>
    <STMTTRN>
      <TRNTYPE>CREDIT
      <DTPOSTED>20261110120000[-3:BRT]
      <TRNAMT>2000.00
      <FITID>ABC124
      <MEMO>Venda de bezerros
    </STMTTRN>
    <STMTTRN>
      <TRNTYPE>DEBIT
      <DTPOSTED>data-invalida
      <TRNAMT>-10.00
      <FITID>IGNORAR
    </STMTTRN>
  `;

  const parsed = parseOfx(sgml);
  assert.equal(parsed.transactions.length, 2);
  assert.equal(parsed.skipped, 1);
  assert.equal(parsed.transactions[0].postedAt, "2026-11-01");
  assert.equal(parsed.transactions[0].amountCents, -150000);
  assert.equal(parsed.transactions[0].memo, "Adubo & corretivo");
  assert.equal(parsed.transactions[1].amountCents, 200000);

  const xml = `
    <STMTTRN>
      <DTPOSTED>20261110</DTPOSTED>
      <TRNAMT>1.234,56</TRNAMT>
      <FITID>X1</FITID>
      <NAME>Venda &lt;direta&gt;</NAME>
    </STMTTRN>
  `;
  const xmlParsed = parseOfx(xml);
  assert.equal(xmlParsed.transactions.length, 1);
  assert.equal(xmlParsed.transactions[0].amountCents, 123456);
  assert.equal(xmlParsed.transactions[0].memo, "Venda <direta>");

  assert.equal(parseOfxDate("20261301"), null);
  assert.equal(parseOfxDate("20260230"), null);
  assert.equal(parseOfxAmount("abc"), null);
  assert.equal(parseOfxAmount("0"), null);
});

test("margem: agrupa por safra, lote e atividade", () => {
  const centers: LocalCostCenter[] = [
    {
      id: "cSeasonA",
      name: "Soja A",
      farm_id: null,
      field_id: null,
      lot_id: null,
      season_label: "Soja 25/26",
      kind: "field",
    },
    {
      id: "cSeasonB",
      name: "Soja B",
      farm_id: null,
      field_id: null,
      lot_id: null,
      season_label: "Soja 25/26",
      kind: "field",
    },
    {
      id: "cMilho",
      name: "Milho",
      farm_id: null,
      field_id: null,
      lot_id: null,
      season_label: "Milho 25/26",
      kind: "field",
    },
    {
      id: "cLot",
      name: "Engorda",
      farm_id: null,
      field_id: null,
      lot_id: "lot1",
      season_label: null,
      kind: "lot",
    },
    {
      id: "cActivity",
      name: "Pecuária",
      farm_id: null,
      field_id: null,
      lot_id: null,
      season_label: null,
      kind: "activity",
    },
    {
      id: "cGeneral",
      name: "Estrutura",
      farm_id: null,
      field_id: null,
      lot_id: null,
      season_label: null,
      kind: "general",
    },
  ];
  const lots: LocalLot[] = [
    { id: "lot1", farm_id: "farm1", name: "Lote 1" },
  ];

  const base: LocalFinanceEntry = {
    id: "base",
    farm_id: null,
    cost_center_id: null,
    account_id: null,
    kind: "payable",
    status: "open",
    description: "Conta",
    amount_cents: 0,
    due_date: "2026-11-30",
    paid_at: null,
    category: null,
    notes: null,
  };

  const entries: LocalFinanceEntry[] = [
    {
      ...base,
      id: "soja-receita",
      kind: "receivable",
      cost_center_id: "cSeasonA",
      amount_cents: 300000,
    },
    {
      ...base,
      id: "soja-custo-a",
      cost_center_id: "cSeasonA",
      amount_cents: 150000,
    },
    {
      ...base,
      id: "soja-custo-b",
      cost_center_id: "cSeasonB",
      amount_cents: 50000,
    },
    {
      ...base,
      id: "milho-custo",
      cost_center_id: "cMilho",
      amount_cents: 40000,
    },
    {
      ...base,
      id: "lote-receita",
      kind: "receivable",
      cost_center_id: "cLot",
      amount_cents: 100000,
    },
    {
      ...base,
      id: "lote-custo",
      cost_center_id: "cLot",
      amount_cents: 60000,
    },
    {
      ...base,
      id: "atividade-receita",
      kind: "receivable",
      cost_center_id: "cActivity",
      amount_cents: 80000,
    },
    {
      ...base,
      id: "atividade-custo",
      cost_center_id: "cActivity",
      amount_cents: 30000,
    },
    {
      ...base,
      id: "geral-custo",
      cost_center_id: "cGeneral",
      amount_cents: 10000,
    },
    {
      ...base,
      id: "sem-centro",
      kind: "receivable",
      amount_cents: 50000,
    },
  ];

  const season = marginBySeason(centers, entries);
  const soja = season.rows.find((row) => row.label === "Soja 25/26");
  const milho = season.rows.find((row) => row.label === "Milho 25/26");
  assert.ok(soja);
  assert.ok(milho);
  assert.equal(soja.revenueCents, 300000);
  assert.equal(soja.costCents, 200000);
  assert.equal(soja.marginCents, 100000);
  assert.equal(soja.marginPercent, 33.3);
  assert.equal(soja.complete, true);
  assert.equal(milho.revenueCents, 0);
  assert.equal(milho.costCents, 40000);
  assert.equal(milho.marginCents, -40000);
  assert.equal(milho.marginPercent, null);
  assert.equal(milho.complete, false);
  assert.equal(season.unallocated.count, 6);
  assert.equal(season.unallocated.revenueCents, 230000);
  assert.equal(season.unallocated.costCents, 100000);

  const lot = marginByLot(centers, lots, entries);
  assert.equal(lot.rows.length, 1);
  assert.equal(lot.rows[0].label, "Lote 1");
  assert.equal(lot.rows[0].marginCents, 40000);
  assert.equal(lot.rows[0].marginPercent, 40);
  assert.equal(lot.unallocated.count, 8);

  const activity = marginByActivity(centers, entries);
  assert.equal(activity.rows.length, 1);
  assert.equal(activity.rows[0].label, "Pecuária");
  assert.equal(activity.rows[0].revenueCents, 80000);
  assert.equal(activity.rows[0].costCents, 30000);
  assert.equal(activity.rows[0].marginPercent, 62.5);
  assert.equal(activity.unallocated.count, 8);
});

test("painel: estoque mínimo, carência e pesagem atrasada", () => {
  const items: LocalItem[] = [
    {
      id: "itemA",
      name: "Ureia",
      unit: "kg",
      kind: "input",
      min_stock: "10",
    },
    {
      id: "itemB",
      name: "Sal mineral",
      unit: "kg",
      kind: "input",
      min_stock: "5",
    },
    {
      id: "itemC",
      name: "Sem mínimo",
      unit: "un",
      kind: "input",
      min_stock: null,
    },
  ];
  const baseMovement: LocalStockMovement = {
    id: "m",
    farm_id: "farm1",
    warehouse_id: "w1",
    item_id: "itemA",
    kind: "in",
    quantity: "0",
    occurred_at: "2026-11-01T12:00:00.000Z",
    reason: null,
    unit_cost_cents: null,
  };
  const movements: LocalStockMovement[] = [
    { ...baseMovement, id: "m1", item_id: "itemA", quantity: "8" },
    { ...baseMovement, id: "m2", item_id: "itemA", kind: "out", quantity: "2" },
    { ...baseMovement, id: "m3", item_id: "itemB", quantity: "5" },
    {
      ...baseMovement,
      id: "m4",
      item_id: "itemB",
      kind: "transfer_out",
      quantity: "1",
    },
    {
      ...baseMovement,
      id: "m5",
      item_id: "itemB",
      kind: "transfer_in",
      quantity: "1",
    },
  ];

  const alerts = stockAlerts(items, movements);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].itemId, "itemA");
  assert.equal(alerts[0].balance, 6);
  assert.equal(alerts[0].minStock, 10);

  const lots: LocalLot[] = [{ id: "lot1", farm_id: "farm1", name: "Lote 1" }];
  const animals: LocalAnimal[] = [
    {
      id: "a1",
      farm_id: "farm1",
      lot_id: "lot1",
      tag: "A1",
      sex: "female",
      category: "cow",
      birth_date: null,
      status: "active",
      row_version: 1,
    },
    {
      id: "a2",
      farm_id: "farm1",
      lot_id: "lot1",
      tag: "A2",
      sex: "female",
      category: "cow",
      birth_date: null,
      status: "active",
      row_version: 1,
    },
    {
      id: "a3",
      farm_id: "farm1",
      lot_id: "lot1",
      tag: "A3",
      sex: "female",
      category: "cow",
      birth_date: null,
      status: "active",
      row_version: 1,
    },
  ];
  const now = new Date("2026-11-19T12:00:00.000Z").getTime();
  const events: LocalHealthEvent[] = [
    {
      id: "h1",
      farm_id: "farm1",
      animal_id: "a1",
      lot_id: null,
      kind: "treatment",
      product: "Antibiótico",
      dose: null,
      applied_at: "2026-11-17T12:00:00.000Z",
      withdrawal_days: 5,
      notes: null,
    },
    {
      id: "h2",
      farm_id: "farm1",
      animal_id: "a2",
      lot_id: null,
      kind: "vaccination",
      product: "Vacina",
      dose: null,
      applied_at: "2026-10-01T12:00:00.000Z",
      withdrawal_days: 0,
      notes: null,
    },
  ];

  const withdrawals = activeWithdrawals(events, animals, lots, now);
  assert.equal(withdrawals.length, 1);
  assert.equal(withdrawals[0].animalTag, "A1");
  assert.equal(withdrawals[0].lotName, "Lote 1");
  assert.equal(withdrawals[0].daysLeft, 3);

  const weighings: LocalWeighing[] = [
    {
      id: "w1",
      farm_id: "farm1",
      animal_id: "a1",
      weight_kg: "400",
      measured_at: "2026-11-10T12:00:00.000Z",
    },
    {
      id: "w2",
      farm_id: "farm1",
      animal_id: "a2",
      weight_kg: "350",
      measured_at: "2026-07-01T12:00:00.000Z",
    },
  ];
  const stale = staleWeighingAnimals(animals, weighings, 90, now);
  assert.deepEqual(
    stale.map((animal) => animal.tag),
    ["A2", "A3"],
  );

  const harvests: LocalHarvest[] = [
    {
      id: "hv1",
      farm_id: "farm1",
      field_id: "field1",
      season_label: "Soja 25/26",
      harvested_at: "2026-03-01T12:00:00.000Z",
      area_ha: "40",
      quantity: "1200",
      unit: "sc",
      notes: null,
    },
    {
      id: "hv2",
      farm_id: "farm1",
      field_id: "field2",
      season_label: "Soja 25/26",
      harvested_at: "2026-03-02T12:00:00.000Z",
      area_ha: "10",
      quantity: "300",
      unit: "sc",
      notes: null,
    },
  ];
  const seasons = seasonSummaries(harvests);
  assert.equal(seasons.length, 1);
  assert.equal(seasons[0].areaHa, 50);
  assert.equal(seasons[0].sacas, 1500);
  assert.equal(seasons[0].productivity, 30);
});

test("frota: custo/hora e preventiva por horímetro", () => {
  const machine: LocalMachine = {
    id: "m1",
    farm_id: "farm1",
    name: "Trator 1",
    kind: "tractor",
    status: "active",
    initial_hour_meter: "100",
    hour_meter: "700",
    service_interval_hours: "250",
    notes: null,
  };
  const baseLog: LocalMachineLog = {
    id: "l",
    farm_id: "farm1",
    machine_id: "m1",
    kind: "service",
    occurred_at: "2026-11-01T12:00:00.000Z",
    hour_meter: "0",
    quantity: null,
    cost_cents: 0,
    description: null,
    notes: null,
  };
  const logs: LocalMachineLog[] = [
    {
      ...baseLog,
      id: "l1",
      kind: "fuel",
      hour_meter: "200",
      quantity: "10",
      cost_cents: 50000,
    },
    {
      ...baseLog,
      id: "l2",
      kind: "maintenance",
      hour_meter: "350",
      cost_cents: 30000,
    },
    {
      ...baseLog,
      id: "l3",
      kind: "service",
      hour_meter: "390",
      cost_cents: 20000,
    },
  ];

  const summary = machineSummary(machine, logs);
  assert.equal(summary.currentHour, 700);
  assert.equal(summary.hoursWorked, 600);
  assert.equal(summary.totalCostCents, 100000);
  assert.equal(summary.fuelLiters, 10);
  assert.equal(summary.fuelCostCents, 50000);
  assert.equal(summary.maintenanceCostCents, 50000);
  assert.equal(summary.costPerHourCents, 167);
  assert.equal(summary.lastServiceHour, 390);
  assert.equal(summary.nextServiceHour, 640);
  assert.equal(summary.dueInHours, -60);
  assert.equal(summary.serviceDue, true);

  const second: LocalMachine = {
    ...machine,
    id: "m2",
    name: "Caminhão",
    kind: "truck",
    initial_hour_meter: "0",
    hour_meter: "100",
    service_interval_hours: null,
  };
  const fleet = fleetSummary([machine, second], logs);
  assert.equal(fleet.machines.length, 2);
  assert.equal(fleet.dueCount, 1);
  assert.equal(fleet.totalCostCents, 100000);
});

test("vacinação: próximo vencimento a partir do último evento", () => {
  const animals: LocalAnimal[] = [
    {
      id: "a1",
      farm_id: "farm1",
      lot_id: "lot1",
      tag: "A1",
      sex: "female",
      category: "cow",
      birth_date: null,
      status: "active",
      row_version: 1,
    },
  ];
  const baseEvent: LocalHealthEvent = {
    id: "e",
    farm_id: "farm1",
    animal_id: null,
    lot_id: null,
    kind: "vaccination",
    product: "Vacina Aftosa",
    dose: null,
    applied_at: "2026-11-10T12:00:00.000Z",
    withdrawal_days: 0,
    notes: null,
  };
  const events: LocalHealthEvent[] = [
    { ...baseEvent, id: "e1", lot_id: "lot1" },
    { ...baseEvent, id: "e2", product: "Raiva", applied_at: "2026-11-01T12:00:00.000Z", farm_id: "farm1" },
  ];
  const baseSchedule: LocalHealthSchedule = {
    id: "s",
    farm_id: "farm1",
    lot_id: null,
    animal_id: null,
    product: "Vacina",
    interval_days: 30,
    first_due_at: "2026-11-01",
    active: true,
    notes: null,
  };
  const schedules: LocalHealthSchedule[] = [
    {
      ...baseSchedule,
      id: "s1",
      lot_id: "lot1",
      product: " vacina aftosa ",
    },
    {
      ...baseSchedule,
      id: "s2",
      animal_id: "a1",
      product: "Vermífugo",
      first_due_at: "2026-11-10",
    },
    {
      ...baseSchedule,
      id: "s3",
      product: "Raiva",
      interval_days: 30,
      first_due_at: "2026-11-01",
    },
    {
      ...baseSchedule,
      id: "s4",
      product: "Inativa",
      active: false,
      first_due_at: "2026-01-01",
    },
  ];

  const now = new Date("2026-11-19T12:00:00.000Z").getTime();
  const statuses = vaccinationStatuses(schedules, events, animals, {
    now,
    windowDays: 30,
  });
  assert.equal(statuses.length, 3);

  const aftosa = statuses.find((status) => status.scheduleId === "s1");
  assert.ok(aftosa);
  assert.equal(aftosa.lastAppliedAt, "2026-11-10T12:00:00.000Z");
  assert.equal(aftosa.nextDueAt, "2026-12-10");
  assert.equal(aftosa.daysUntil, 21);
  assert.equal(aftosa.overdue, false);
  assert.equal(aftosa.dueSoon, true);

  const vermifugo = statuses.find((status) => status.scheduleId === "s2");
  assert.ok(vermifugo);
  assert.equal(vermifugo.nextDueAt, "2026-11-10");
  assert.equal(vermifugo.daysUntil, -9);
  assert.equal(vermifugo.overdue, true);

  const raiva = statuses.find((status) => status.scheduleId === "s3");
  assert.ok(raiva);
  assert.equal(raiva.nextDueAt, "2026-12-01");
  assert.equal(raiva.daysUntil, 12);

  assert.equal(
    dueVaccinations(schedules, events, animals, { now, windowDays: 30 })
      .length,
    3,
  );
});

test("relatórios agendados: avança semanal/mensal e detecta vencimento", () => {
  assert.equal(
    advanceReportDate("weekly", 1, null, "2026-11-19"),
    "2026-11-23",
  );
  assert.equal(
    advanceReportDate("weekly", 4, null, "2026-11-19"),
    "2026-11-26",
  );
  assert.equal(
    advanceReportDate("monthly", null, 5, "2026-11-19"),
    "2026-12-05",
  );
  assert.equal(
    advanceReportDate("monthly", null, 31, "2026-11-19"),
    "2026-12-31",
  );

  const base: LocalReportSchedule = {
    id: "r1",
    report_key: "finance",
    frequency: "monthly",
    weekday: null,
    day_of_month: 19,
    next_run_at: "2026-11-19",
    last_run_at: null,
    active: true,
    notes: null,
  };
  assert.equal(reportScheduleDue(base, "2026-11-19"), true);
  assert.equal(reportScheduleDue(base, "2026-11-18"), false);
  assert.equal(
    reportScheduleDue({ ...base, active: false }, "2026-11-19"),
    false,
  );

  const due = dueReportSchedules(
    [
      base,
      { ...base, id: "r2", next_run_at: "2026-11-20" },
      { ...base, id: "r3", next_run_at: "2026-11-17" },
    ],
    "2026-11-19",
  );
  assert.deepEqual(
    due.map((schedule) => schedule.id),
    ["r3", "r1"],
  );
});

test("planos: limites, uso e rótulos", () => {
  const limits = parsePlanLimits({
    farms: 3,
    users: 15,
    animals: 10000,
    modules: ["core", "finance", 42],
  });
  assert.equal(limits.farms, 3);
  assert.equal(limits.users, 15);
  assert.equal(limits.animals, 10000);
  assert.deepEqual(limits.modules, ["core", "finance"]);

  assert.deepEqual(parsePlanLimits(null), {});
  assert.deepEqual(parsePlanLimits({ farms: -1, users: "x" }), {
    farms: undefined,
    users: undefined,
    animals: undefined,
    modules: undefined,
  });

  assert.equal(usagePercent(1, 3), 33);
  assert.equal(usagePercent(5, 3), 100);
  assert.equal(usagePercent(0, 0), null);
  assert.equal(usagePercent(4, undefined), null);

  assert.equal(planStatusLabel("active"), "Ativa");
  assert.equal(planStatusLabel("x"), "x");
  assert.equal(planModulesLabel(["core", "finance"]), "Núcleo · Financeiro");
  assert.equal(planModulesLabel([]), "—");
});

test("planos: recomenda o menor plano que cobre o uso", () => {
  const plans: RecommendationPlan[] = [
    {
      code: "trial",
      name: "Avaliação",
      priceCents: 0,
      annualPriceCents: 0,
      sortOrder: 1,
      limits: { farms: 1, users: 3, animals: 200 },
    },
    {
      code: "essencial",
      name: "Essencial",
      priceCents: 19900,
      annualPriceCents: 199000,
      sortOrder: 2,
      limits: { farms: 1, users: 5, animals: 1000 },
    },
    {
      code: "profissional",
      name: "Profissional",
      priceCents: 49900,
      annualPriceCents: 499000,
      sortOrder: 3,
      limits: { farms: 3, users: 15, animals: 10000 },
    },
  ];

  assert.equal(
    planFits(plans[1], { farms: 1, users: 5, animals: 1000 }),
    true,
  );
  assert.equal(
    planFits(plans[1], { farms: 2, users: 5, animals: 1000 }),
    false,
  );

  const small = recommendPlan(plans, { farms: 1, users: 4, animals: 300 });
  assert.ok(small);
  assert.equal(small.plan.code, "essencial");
  assert.equal(small.fits, true);

  const medium = recommendPlan(plans, { farms: 2, users: 10, animals: 3000 });
  assert.ok(medium);
  assert.equal(medium.plan.code, "profissional");
  assert.equal(medium.fits, true);

  const tooBig = recommendPlan(plans, { farms: 9, users: 40, animals: 50000 });
  assert.ok(tooBig);
  assert.equal(tooBig.plan.code, "profissional");
  assert.equal(tooBig.fits, false);

  assert.equal(
    annualSavingsCents(plans[1]),
    19900 * 12 - 199000,
  );
  assert.equal(cyclePriceCents(plans[1], "month"), 19900);
  assert.equal(cyclePriceCents(plans[1], "year"), 199000);
});

test("WhatsApp: normaliza telefone e monta links", () => {
  assert.equal(
    normalizeWhatsAppPhone("(67) 99999-0000"),
    "5567999990000",
  );
  assert.equal(
    normalizeWhatsAppPhone("+55 67 99999-0000"),
    "5567999990000",
  );
  assert.equal(normalizeWhatsAppPhone("123"), null);
  assert.equal(normalizeWhatsAppPhone(""), null);

  const link = whatsappLink(
    "(67) 99999-0000",
    inviteWhatsAppMessage("Fazenda Boa Vista", "https://x.test/convite/abc"),
  );
  assert.ok(link.startsWith("https://wa.me/5567999990000?text="));
  assert.ok(link.includes("Fazenda%20Boa%20Vista"));
  assert.ok(link.includes("convite%2Fabc"));

  const share = whatsappLink(null, "Olá");
  assert.ok(share.startsWith("https://wa.me/?text="));

  const alerts = alertsWhatsAppMessage("Fazenda", [
    { title: "Estoque baixo", detail: "Ureia" },
  ]);
  assert.ok(alerts.includes("Estoque baixo"));
  assert.ok(alerts.includes("Ureia"));
});

test("clima: códigos, rótulos e formatação", () => {
  assert.equal(weatherKind(0), "clear");
  assert.equal(weatherKind(2), "partly");
  assert.equal(weatherKind(3), "cloudy");
  assert.equal(weatherKind(45), "fog");
  assert.equal(weatherKind(53), "drizzle");
  assert.equal(weatherKind(63), "rain");
  assert.equal(weatherKind(73), "snow");
  assert.equal(weatherKind(81), "showers");
  assert.equal(weatherKind(95), "storm");

  assert.equal(weatherLabel(0), "Céu limpo");
  assert.equal(weatherLabel(95), "Tempestade");
  assert.equal(formatTemperature(24.6), "25°C");
  assert.equal(formatRain(0), "0 mm");
  assert.equal(formatRain(12.34), "12,3 mm");
  assert.equal(weatherCacheKey("farm1"), "agro:weather:farm1");
  assert.equal(dayLabel("2026-11-21", 0), "Hoje");
  assert.equal(dayLabel("2026-11-22", 1), "Amanhã");
  assert.equal(dayLabel("2026-11-23", 2), "seg.");
});

test("busca global: normaliza acentos e ordena por relevância", () => {
  const entries: SearchEntry[] = [
    {
      id: "1",
      label: "Reprodução",
      description: "Cio e IATF",
      href: "/reproducao",
      group: "Páginas",
    },
    {
      id: "2",
      label: "Rebanho",
      description: "Animais e pesagens",
      href: "/rebanho",
      group: "Páginas",
    },
    {
      id: "3",
      label: "Vacina Aftosa",
      description: "Animal 1042",
      href: "/rebanho",
      group: "Animais",
    },
  ];

  assert.equal(normalizeSearch("Reprodução"), "reproducao");
  assert.deepEqual(
    filterSearch(entries, "rebanho").map((entry) => entry.id),
    ["2"],
  );
  assert.deepEqual(
    filterSearch(entries, "repro").map((entry) => entry.id),
    ["1"],
  );
  assert.deepEqual(
    filterSearch(entries, "aftosa").map((entry) => entry.id),
    ["3"],
  );
  assert.equal(filterSearch(entries, "zzz").length, 0);
  assert.deepEqual(
    filterSearch(entries, "").map((entry) => entry.id),
    ["1", "2", "3"],
  );
});

test("contábil: competência e caixa com partidas equilibradas", () => {
  const farms: LocalFarm[] = [
    {
      id: "farm1",
      name: "Fazenda 1",
      city: null,
      state: null,
      total_area_ha: null,
    },
  ];
  const centers: LocalCostCenter[] = [
    {
      id: "center1",
      name: "Lavoura",
      farm_id: "farm1",
      field_id: null,
      lot_id: null,
      season_label: "Soja 25/26",
      kind: "field",
    },
  ];
  const accounts: LocalFinanceAccount[] = [
    {
      id: "acc1",
      name: "Conta principal",
      kind: "bank",
      opening_balance_cents: 0,
      is_active: true,
    },
  ];
  const base: LocalFinanceEntry = {
    id: "e",
    farm_id: "farm1",
    cost_center_id: "center1",
    account_id: "acc1",
    kind: "payable",
    status: "open",
    description: "Conta",
    amount_cents: 0,
    due_date: "2026-12-10",
    paid_at: null,
    category: "Insumos",
    notes: null,
  };
  const entries: LocalFinanceEntry[] = [
    {
      ...base,
      id: "payable",
      amount_cents: 150000,
    },
    {
      ...base,
      id: "receivable",
      kind: "receivable",
      status: "paid",
      description: "Venda",
      amount_cents: 300000,
      due_date: "2026-11-20",
      paid_at: "2026-11-20T12:00:00.000Z",
    },
    {
      ...base,
      id: "canceled",
      status: "canceled",
      amount_cents: 999,
    },
  ];
  const input = { entries, farms, centers, accounts };

  const accrual = accrualJournal(input);
  assert.equal(accrual.length, 2);
  const payable = accrual.find((row) => row.id === "payable");
  const receivable = accrual.find((row) => row.id === "receivable");
  assert.ok(payable);
  assert.ok(receivable);
  assert.equal(payable.debitAccount, "4.1.01 Despesas operacionais");
  assert.equal(payable.creditAccount, "2.1.01 Fornecedores / contas a pagar");
  assert.equal(receivable.debitAccount, "1.1.01 Clientes / contas a receber");
  assert.equal(receivable.creditAccount, "3.1.01 Receitas");
  assert.equal(receivable.farmName, "Fazenda 1");
  assert.equal(receivable.centerName, "Lavoura");

  const cash = cashJournal(input);
  assert.equal(cash.length, 1);
  assert.equal(cash[0].id, "receivable");
  assert.equal(cash[0].date, "2026-11-20");
  assert.equal(cash[0].debitAccount, "1.1.03 Caixa e bancos");
  assert.equal(cash[0].creditAccount, "1.1.01 Clientes / contas a receber");
  assert.equal(cash[0].bankAccount, "Conta principal");

  assert.deepEqual(journalMonthOptions(input, "accrual"), [
    "2026-12",
    "2026-11",
  ]);
  assert.deepEqual(journalMonthOptions(input, "cash"), ["2026-11"]);

  const filtered = filterJournalByMonth(accrual, "2026-12");
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, "payable");

  const totals = journalTotals(accrual);
  assert.equal(totals.debitCents, totals.creditCents);
  assert.equal(totals.debitCents, 450000);
});
