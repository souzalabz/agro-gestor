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
import { billingInvoice, field, appUser, membership } from "../db/schema";
import { createFarm } from "../server/services/farm";
import { inviteMember, updateMemberRole } from "../server/services/team";
import {
  completeOnboarding,
  getOnboardingState,
} from "../server/services/onboarding";
import {
  getPlatformOverview,
  isPlatformAdmin,
} from "../server/services/admin";

const dataDir = mkdtempSync(join(tmpdir(), "agro-billing-"));
process.env.PGLITE_DIR = dataDir;
process.env.AGRO_TEST_PGLITE = "1";

const U1 = "00000000-0000-4000-8000-00000000a001";
const U2 = "00000000-0000-4000-8000-00000000a002";
const U3 = "00000000-0000-4000-8000-00000000a003";
const U4 = "00000000-0000-4000-8000-00000000a004";
const U5 = "00000000-0000-4000-8000-00000000a005";
const O1 = "00000000-0000-4000-8000-00000000b001";
const O2 = "00000000-0000-4000-8000-00000000b002";
const O3 = "00000000-0000-4000-8000-00000000b003";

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
      ('${U3}', 'b3@teste.local', 'x', 'Outro'),
      ('${U4}', 'b4@teste.local', 'x', 'Owner Trial'),
      ('${U5}', 'b5@teste.local', 'x', 'Admin Org');

    insert into organization (id, name, slug, plan_code) values
      ('${O1}', 'Org Billing', 'org-billing', 'trial'),
      ('${O2}', 'Org Outra', 'org-outra', 'trial'),
      ('${O3}', 'Org Trial', 'org-trial', 'trial');

    insert into membership (id, org_id, user_id, role, status) values
      ('00000000-0000-4000-8000-00000000c001', '${O1}', '${U1}', 'owner', 'active'),
      ('00000000-0000-4000-8000-00000000c002', '${O1}', '${U2}', 'manager', 'active'),
      ('00000000-0000-4000-8000-00000000c003', '${O2}', '${U3}', 'owner', 'active'),
      ('00000000-0000-4000-8000-00000000c004', '${O3}', '${U4}', 'owner', 'active'),
      ('00000000-0000-4000-8000-00000000c005', '${O1}', '${U5}', 'admin', 'active');

    update app_user set is_platform_admin = true where id = '${U1}';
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
  assert.equal(before.usage.users, 3);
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
  const own = await asUser(U1, (db) =>
    db.select().from(billingInvoice).where(eq(billingInvoice.orgId, O1)),
  );
  assert.equal(own.length, 2);

  const manager = await asUser(U2, (db) =>
    db.select().from(billingInvoice).where(eq(billingInvoice.orgId, O1)),
  );
  assert.equal(manager.length, 0);

  const foreign = await asUser(U3, (db) =>
    db.select().from(billingInvoice).where(eq(billingInvoice.orgId, O1)),
  );
  assert.equal(foreign.length, 0);
});

test("billing: limites do plano bloqueiam fazenda e usuário", async () => {
  const farmInput = {
    name: "Fazenda Trial",
    city: null,
    state: null,
    totalAreaHa: null,
    notes: null,
  };

  const firstFarm = await createFarm(U4, O3, farmInput);
  assert.equal(firstFarm.ok, true);

  const secondFarm = await createFarm(U4, O3, {
    ...farmInput,
    name: "Fazenda Dois",
  });
  assert.equal(secondFarm.ok, false);
  if (!secondFarm.ok) {
    assert.match(secondFarm.error, /1 fazenda/);
  }

  const firstInvite = await inviteMember(U4, O3, {
    email: "convidado1@teste.local",
    role: "manager",
  });
  assert.equal(firstInvite.ok, true);

  const secondInvite = await inviteMember(U4, O3, {
    email: "convidado2@teste.local",
    role: "manager",
  });
  assert.equal(secondInvite.ok, true);

  const thirdInvite = await inviteMember(U4, O3, {
    email: "convidado3@teste.local",
    role: "manager",
  });
  assert.equal(thirdInvite.ok, false);
  if (!thirdInvite.ok) {
    assert.match(thirdInvite.error, /3 usuário/);
  }
});

test("onboarding: exige área e primeiro registro antes de concluir", async () => {
  const initial = await getOnboardingState(U3, O2);
  assert.equal(initial.completedAt, null);
  assert.equal(initial.requiredDone, false);
  assert.equal(initial.counts.farms, 0);

  const incomplete = await completeOnboarding(U3, O2);
  assert.equal(incomplete.ok, false);

  const farm = await createFarm(U3, O2, {
    name: "Sede",
    city: null,
    state: null,
    totalAreaHa: 10,
    notes: null,
  });
  assert.equal(farm.ok, true);
  if (!farm.ok) return;

  const mid = await getOnboardingState(U3, O2);
  assert.equal(mid.counts.farmsWithArea, 1);
  assert.equal(mid.requiredDone, false);
  assert.equal(mid.progress, 33);

  await asUser(U3, (db) =>
    db.insert(field).values({
      id: crypto.randomUUID(),
      orgId: O2,
      farmId: farm.farmId,
      name: "Talhão 1",
      areaHa: "10",
    }),
  );

  const ready = await getOnboardingState(U3, O2);
  assert.equal(ready.requiredDone, true);
  assert.equal(ready.progress, 67);

  const done = await completeOnboarding(U3, O2);
  assert.equal(done.ok, true);

  const final = await getOnboardingState(U3, O2);
  assert.ok(final.completedAt);
});

test("admin: somente platform admin acessa a visão cross-org", async () => {
  assert.equal(await isPlatformAdmin(U1), true);
  assert.equal(await isPlatformAdmin(U2), false);

  const overview = await getPlatformOverview();
  assert.equal(overview.totals.organizations, 3);
  assert.ok(overview.totals.farms >= 1);
  assert.ok(overview.totals.users >= 4);
  assert.ok(overview.totals.active >= 1);
  assert.ok(overview.openInvoices.count >= 1);
});

test("segurança: admin não rebaixa owner e app_client não altera platform admin", async () => {
  const demote = await updateMemberRole(
    U5,
    O1,
    "00000000-0000-4000-8000-00000000c001",
    "manager",
  );
  assert.equal(demote.ok, false);
  if (!demote.ok) {
    assert.match(demote.error, /proprietário/i);
  }

  const profile = await asUser(U1, (db) =>
    db
      .update(appUser)
      .set({ fullName: "Owner Seguro" })
      .where(eq(appUser.id, U1)),
  );
  assert.ok(profile);

  await assert.rejects(
    asUser(U1, (db) =>
      db
        .update(appUser)
        .set({ isPlatformAdmin: false })
        .where(eq(appUser.id, U1)),
    ),
  );

  await assert.rejects(
    asUser(U5, (db) =>
      db
        .update(membership)
        .set({ role: "manager" })
        .where(
          eq(
            membership.id,
            "00000000-0000-4000-8000-00000000c001",
          ),
        ),
    ),
  );

  await assert.rejects(
    asUser(U2, (db) =>
      db
        .select({ hash: appUser.passwordHash })
        .from(appUser)
        .limit(1),
    ),
  );
});
