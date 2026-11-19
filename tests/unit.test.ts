import assert from "node:assert/strict";
import test from "node:test";
import { gmdBetween } from "../lib/herd";
import { healthReleaseDate, healthWithdrawalStatus } from "../lib/health";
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
import type {
  LocalFinanceAccount,
  LocalFinanceEntry,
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
