import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, before } from "node:test";
import { eq } from "drizzle-orm";
import { asUser, closeDb, getRaw } from "../db/pg";
import { billingInvoice } from "../db/schema";

const dataDir = mkdtempSync(join(tmpdir(), "agro-billing-"));
process.env.PGLITE_DIR = dataDir;

const U1 = "00000000-0000-4000-8000-00000000a001";
const U2 = "00000000-0000-4000-8000-00000000a002";
const U3 = "00000000-0000-4000-8000-00000000a003";
const O1 = "00000000-0000-4000-8000-00000000b001";
const O2 = "00000000-0000-4000-8000-00000000b002";

type BillingModule = typeof import("../server/services/billing");
let getBillingOverview: BillingModule["getBillingOverview"];
let changePlan: BillingModule["changePlan"];
let createInvoice: BillingModule["createInvoice"];
let markInvoicePaid: BillingModule["markInvoicePaid"];

before(async () => {
  const raw = getRaw();

  for (const file of readdirSync(join(process.cwd(), "docs", "db"))
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    await raw.exec(
      readFileSync(join(process.cwd(), "docs", "db", file), "utf8"),
    );
  }

  await raw.exec(`
    insert into app_user (id, email, password_hash, full_name) values
      ('${U1}', 'b1@teste.local', 'x', 'Owner'),
      ('${U2}', 'b2@teste.local', 'x', 'Manager'),
      ('${U3}', 'b3@teste.local', 'x', 'Outro');

    insert into organization (id, name, slug, plan_code) values
      ('${O1}', 'Org Billing', 'org-billing', 'trial'),
      ('${O2}', 'Org Outra', 'org-outra', 'trial');

    insert into membership (id, org_id, user_id, role, status) values
      ('00000000-0000-4000-8000-00000000c001', '${O1}', '${U1}', 'owner', 'active'),
      ('00000000-0000-4000-8000-00000000c002', '${O1}', '${U2}', 'manager', 'active'),
      ('00000000-0000-4000-8000-00000000c003', '${O2}', '${U3}', 'owner', 'active');
  `);

  const billing = await import("../server/services/billing");
  getBillingOverview = billing.getBillingOverview;
  changePlan = billing.changePlan;
  createInvoice = billing.createInvoice;
  markInvoicePaid = billing.markInvoicePaid;
});

after(async () => {
  await closeDb();
  rmSync(dataDir, { recursive: true, force: true });
});

test("billing: visão de plano, troca e fatura manual", async () => {
  const before = await getBillingOverview(U1, O1);
  assert.equal(before.organization.planCode, "trial");
  assert.equal(before.organization.status, "trial");
  assert.equal(before.usage.users, 2);
  assert.equal(before.plans.length, 3);
  assert.equal(before.invoices.length, 0);

  const changed = await changePlan(U1, O1, "essencial");
  assert.equal(changed.ok, true);

  const afterUpgrade = await getBillingOverview(U1, O1);
  assert.equal(afterUpgrade.organization.planCode, "essencial");
  assert.equal(afterUpgrade.organization.status, "active");
  assert.equal(afterUpgrade.invoices.length, 1);
  const invoice = afterUpgrade.invoices[0];
  assert.equal(invoice.planCode, "essencial");
  assert.equal(invoice.amountCents, 19900);
  assert.equal(invoice.status, "open");

  const duplicate = await createInvoice(U1, O1);
  assert.equal(duplicate.ok, false);

  const paid = await markInvoicePaid(U1, O1, invoice.id);
  assert.equal(paid.ok, true);

  const afterPaid = await getBillingOverview(U1, O1);
  assert.equal(afterPaid.invoices[0].status, "paid");
  assert.ok(afterPaid.invoices[0].paidAt);
  assert.equal(afterPaid.organization.status, "active");

  const annual = await changePlan(U1, O1, "profissional", "year");
  assert.equal(annual.ok, true);

  const afterAnnual = await getBillingOverview(U1, O1);
  assert.equal(afterAnnual.organization.planCode, "profissional");
  assert.equal(afterAnnual.organization.billingCycle, "year");
  const annualInvoice = afterAnnual.invoices.find(
    (invoice) => invoice.billingCycle === "year",
  );
  assert.ok(annualInvoice);
  assert.equal(annualInvoice.amountCents, 499000);
  assert.equal(annualInvoice.planCode, "profissional");
});

test("billing: gerente não troca plano nem escreve fatura", async () => {
  const denied = await changePlan(U2, O1, "profissional");
  assert.equal(denied.ok, false);

  await assert.rejects(
    asUser(U2, (db) =>
      db.insert(billingInvoice).values({
        id: crypto.randomUUID(),
        orgId: O1,
        planCode: "essencial",
        amountCents: 100,
        periodStart: "2026-12-01",
        periodEnd: "2026-12-31",
        dueDate: "2026-12-10",
      }),
    ),
  );
});

test("billing: leitura isolada por organização", async () => {
  const own = await asUser(U2, (db) =>
    db.select().from(billingInvoice).where(eq(billingInvoice.orgId, O1)),
  );
  assert.equal(own.length, 2);

  const foreign = await asUser(U3, (db) =>
    db.select().from(billingInvoice).where(eq(billingInvoice.orgId, O1)),
  );
  assert.equal(foreign.length, 0);
});
