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
import { asUser } from "../db/pg";
import { appUser, membership } from "../db/schema";
import type { SyncMutation } from "../server/services/sync";

const dataDir = mkdtempSync(join(tmpdir(), "agro-sync-"));
process.env.PGLITE_DIR = dataDir;
process.env.AGRO_TEST_PGLITE = "1";

const U1 = "00000000-0000-4000-8000-000000000001";
const U2 = "00000000-0000-4000-8000-000000000002";
const U3 = "00000000-0000-4000-8000-000000000003";
const U4 = "00000000-0000-4000-8000-000000000004";
const O1 = "00000000-0000-4000-8000-000000000101";
const O2 = "00000000-0000-4000-8000-000000000102";
const F1 = "00000000-0000-4000-8000-000000000201";
const F2 = "00000000-0000-4000-8000-000000000202";
const F3 = "00000000-0000-4000-8000-000000000203";
const ANIMAL1 = "00000000-0000-4000-8000-000000000301";
const ANIMAL2 = "00000000-0000-4000-8000-000000000302";

type SyncModule = typeof import("../server/services/sync");

let pushMutations: SyncModule["pushMutations"];
let pullChanges: SyncModule["pullChanges"];
let bootstrapPackage: SyncModule["bootstrapPackage"];
let listPendingConflicts: SyncModule["listPendingConflicts"];
let resolveConflict: SyncModule["resolveConflict"];
let closeDb: (() => Promise<void>) | undefined;
type PgModule = typeof import("../db/pg");
let raw: ReturnType<PgModule["getRaw"]>;

before(async () => {
  const { getRaw } = await import("../db/pg");
  raw = getRaw();

  for (const file of readdirSync(join(process.cwd(), "docs", "db"))
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    await raw.exec(
      readFileSync(join(process.cwd(), "docs", "db", file), "utf8"),
    );
  }

  await raw.exec(`
    insert into app_user (id, email, password_hash, full_name) values
      ('${U1}', 'u1@teste.local', 'x', 'Usuario 1'),
      ('${U2}', 'u2@teste.local', 'x', 'Usuario 2'),
      ('${U3}', 'u3@teste.local', 'x', 'Usuario 3'),
      ('${U4}', 'u4@teste.local', 'x', 'Usuario 4');

    insert into organization (id, name, slug, plan_code) values
      ('${O1}', 'Org 1', 'org-1', 'trial'),
      ('${O2}', 'Org 2', 'org-2', 'trial');

    insert into farm (id, org_id, name) values
      ('${F1}', '${O1}', 'Fazenda 1'),
      ('${F2}', '${O2}', 'Fazenda 2'),
      ('${F3}', '${O1}', 'Fazenda 3');

    insert into membership (id, org_id, user_id, role, status) values
      ('00000000-0000-4000-8000-000000000401', '${O1}', '${U1}', 'manager', 'active'),
      ('00000000-0000-4000-8000-000000000402', '${O2}', '${U2}', 'manager', 'active'),
      ('00000000-0000-4000-8000-000000000403', '${O1}', '${U3}', 'field_worker', 'active'),
      ('00000000-0000-4000-8000-000000000405', '${O1}', '${U4}', 'manager', 'active');

    insert into membership_farm (id, org_id, membership_id, farm_id) values
      ('00000000-0000-4000-8000-000000000404', '${O1}', '00000000-0000-4000-8000-000000000403', '${F1}'),
      ('00000000-0000-4000-8000-000000000406', '${O1}', '00000000-0000-4000-8000-000000000405', '${F1}');

    insert into animal (id, org_id, farm_id, tag, sex, category) values
      ('${ANIMAL1}', '${O1}', '${F1}', 'B001', 'female', 'cow'),
      ('${ANIMAL2}', '${O1}', '${F3}', 'B002', 'female', 'cow');
  `);

  const sync = await import("../server/services/sync");
  pushMutations = sync.pushMutations;
  pullChanges = sync.pullChanges;
  bootstrapPackage = sync.bootstrapPackage;
  listPendingConflicts = sync.listPendingConflicts;
  resolveConflict = sync.resolveConflict;
  ({ closeDb } = await import("../db/pg"));
});

after(async () => {
  if (closeDb) await closeDb();
  rmSync(dataDir, { recursive: true, force: true });
});

function weighingMutation(
  id: string,
  clientMutationId: string,
  farmId = F1,
): SyncMutation {
  return {
    client_mutation_id: clientMutationId,
    entity: "weighing",
    op: "insert",
    payload: {
      id,
      farm_id: farmId,
      animal_id: ANIMAL1,
      weight_kg: 412.5,
      measured_at: new Date().toISOString(),
    },
  };
}

test("push aplica pesagem e reenvio é idempotente", async () => {
  const mutation = weighingMutation(
    "00000000-0000-4000-8000-000000000501",
    "00000000-0000-4000-8000-000000000601",
  );

  const first = await pushMutations(U1, O1, [mutation]);
  assert.equal(first[0].status, "applied");

  const second = await pushMutations(U1, O1, [mutation]);
  assert.equal(second[0].status, "duplicate");
});

test("push rejeita payload inválido sem abortar o lote", async () => {
  const results = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000000602",
      entity: "weighing",
      op: "insert",
      payload: { id: "nao-e-uuid" },
    },
    weighingMutation(
      "00000000-0000-4000-8000-000000000502",
      "00000000-0000-4000-8000-000000000603",
    ),
  ]);

  assert.equal(results[0].status, "rejected");
  assert.equal(results[0].code, "VALIDATION_ERROR");
  assert.equal(results[1].status, "applied");
});

test("referência a fazenda de outra organização é rejeitada", async () => {
  const results = await pushMutations(U1, O1, [
    weighingMutation(
      "00000000-0000-4000-8000-000000000503",
      "00000000-0000-4000-8000-000000000604",
      F2,
    ),
  ]);

  assert.equal(results[0].status, "rejected");
  assert.ok(
    results[0].code === "FORBIDDEN" || results[0].code === "INVALID_REFERENCE",
  );
});

test("RLS bloqueia fazenda fora do escopo do membro", async () => {
  const results = await pushMutations(U3, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000000606",
      entity: "weighing",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000000505",
        farm_id: F3,
        animal_id: ANIMAL2,
        weight_kg: 380,
        measured_at: new Date().toISOString(),
      },
    },
  ]);

  assert.equal(results[0].status, "rejected");
  assert.equal(results[0].code, "FORBIDDEN");
});

test("push aceita diário de campo", async () => {
  const results = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000000605",
      entity: "field_note",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000000504",
        farm_id: F1,
        body: "Pasto 2 com boa disponibilidade",
        observed_at: new Date().toISOString(),
        latitude: -22.2,
        longitude: -54.8,
      },
    },
  ]);

  assert.equal(results[0].status, "applied");
});

test("push cadastra animal e pesagem na sequência", async () => {
  const animalId = "00000000-0000-4000-8000-000000000303";

  const created = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000000701",
      entity: "animal",
      op: "insert",
      payload: {
        id: animalId,
        farm_id: F1,
        tag: "B003",
        sex: "female",
        category: "heifer",
      },
    },
  ]);
  assert.equal(created[0].status, "applied");

  const retry = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000000701",
      entity: "animal",
      op: "insert",
      payload: {
        id: animalId,
        farm_id: F1,
        tag: "B003",
        sex: "female",
        category: "heifer",
      },
    },
  ]);
  assert.equal(retry[0].status, "duplicate");

  const weighingResult = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000000702",
      entity: "weighing",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000000506",
        farm_id: F1,
        animal_id: animalId,
        weight_kg: 280,
        measured_at: new Date().toISOString(),
      },
    },
  ]);
  assert.equal(weighingResult[0].status, "applied");

  const denied = await pushMutations(U3, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000000703",
      entity: "animal",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000000304",
        farm_id: F3,
        tag: "B004",
        sex: "male",
        category: "steer",
      },
    },
  ]);
  assert.equal(denied[0].status, "rejected");
  assert.equal(denied[0].code, "FORBIDDEN");
});

test("push cria lote e move animal mantendo histórico", async () => {
  const lotId = "00000000-0000-4000-8000-000000000801";
  const moveId = "00000000-0000-4000-8000-000000000803";

  const created = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000000802",
      entity: "lot",
      op: "insert",
      payload: { id: lotId, farm_id: F1, name: "Lote Teste" },
    },
  ]);
  assert.equal(created[0].status, "applied");

  const moved = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000000804",
      entity: "animal_move",
      op: "insert",
      payload: {
        id: moveId,
        farm_id: F1,
        animal_id: ANIMAL1,
        lot_id: lotId,
      },
    },
  ]);
  assert.equal(moved[0].status, "applied");

  const retry = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000000804",
      entity: "animal_move",
      op: "insert",
      payload: {
        id: moveId,
        farm_id: F1,
        animal_id: ANIMAL1,
        lot_id: lotId,
      },
    },
  ]);
  assert.equal(retry[0].status, "duplicate");

  const page = await pullChanges(U1, O1, 0, null, 500);
  const animalChange = [...page.changes]
    .reverse()
    .find((change) => change.table === "animal" && change.id === ANIMAL1);
  assert.ok(animalChange);
  assert.equal(
    (animalChange.row as Record<string, unknown>).lot_id,
    lotId,
  );

  const memberships = page.changes.filter(
    (change) => change.table === "lot_membership" && change.id === moveId,
  );
  assert.equal(memberships.length, 1);
});

test("movimentação de animal fora do escopo é rejeitada", async () => {
  const denied = await pushMutations(U3, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000000805",
      entity: "animal_move",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000000806",
        farm_id: F3,
        animal_id: ANIMAL2,
        lot_id: "00000000-0000-4000-8000-000000000801",
      },
    },
  ]);

  assert.equal(denied[0].status, "rejected");
});

test("push cria item, depósito e baixa de estoque com idempotência", async () => {
  const itemId = "00000000-0000-4000-8000-000000000901";
  const warehouseId = "00000000-0000-4000-8000-000000000902";
  const movementId = "00000000-0000-4000-8000-000000000903";

  const created = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000000904",
      entity: "item",
      op: "insert",
      payload: {
        id: itemId,
        name: "Ureia",
        unit: "kg",
        kind: "input",
        min_stock: 100,
      },
    },
    {
      client_mutation_id: "00000000-0000-4000-8000-000000000905",
      entity: "warehouse",
      op: "insert",
      payload: { id: warehouseId, farm_id: F1, name: "Depósito Sede" },
    },
  ]);
  assert.equal(created[0].status, "applied");
  assert.equal(created[1].status, "applied");

  const movement: SyncMutation = {
    client_mutation_id: "00000000-0000-4000-8000-000000000906",
    entity: "stock_movement",
    op: "insert",
    payload: {
      id: movementId,
      farm_id: F1,
      warehouse_id: warehouseId,
      item_id: itemId,
      kind: "out",
      quantity: 25,
      reason: "Adubação de cobertura",
    },
  };

  const out = await pushMutations(U1, O1, [movement]);
  assert.equal(out[0].status, "applied");

  const retry = await pushMutations(U1, O1, [movement]);
  assert.equal(retry[0].status, "duplicate");

  const page = await pullChanges(U1, O1, 0, null, 500);
  const movementChange = page.changes.find(
    (change) => change.table === "stock_movement" && change.id === movementId,
  );
  assert.ok(movementChange);
  assert.equal(
    Number((movementChange.row as Record<string, unknown>).quantity),
    25,
  );
});

test("field worker não cria item, mas pode dar baixa no estoque", async () => {
  const deniedItem = await pushMutations(U3, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000000907",
      entity: "item",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000000908",
        name: "Item proibido",
        unit: "kg",
      },
    },
  ]);
  assert.equal(deniedItem[0].status, "rejected");
  assert.equal(deniedItem[0].code, "FORBIDDEN");

  const movement = await pushMutations(U3, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000000909",
      entity: "stock_movement",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000000910",
        farm_id: F1,
        warehouse_id: "00000000-0000-4000-8000-000000000902",
        item_id: "00000000-0000-4000-8000-000000000901",
        kind: "out",
        quantity: 5,
      },
    },
  ]);
  assert.equal(movement[0].status, "applied");
});

test("push cria talhão e operação com idempotência", async () => {
  const fieldId = "00000000-0000-4000-8000-000000001001";
  const operationId = "00000000-0000-4000-8000-000000001002";

  const created = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000001003",
      entity: "field",
      op: "insert",
      payload: {
        id: fieldId,
        farm_id: F1,
        name: "Talhão 7",
        area_ha: 42.5,
      },
    },
  ]);
  assert.equal(created[0].status, "applied");

  const operation: SyncMutation = {
    client_mutation_id: "00000000-0000-4000-8000-000000001004",
    entity: "field_operation",
    op: "insert",
    payload: {
      id: operationId,
      farm_id: F1,
      field_id: fieldId,
      kind: "spraying",
      area_ha: 42.5,
      notes: "Herbicida em pós-emergência",
    },
  };

  const applied = await pushMutations(U3, O1, [operation]);
  assert.equal(applied[0].status, "applied");

  const retry = await pushMutations(U3, O1, [operation]);
  assert.equal(retry[0].status, "duplicate");

  const page = await pullChanges(U1, O1, 0, null, 500);
  const operationChange = page.changes.find(
    (change) => change.table === "field_operation" && change.id === operationId,
  );
  assert.ok(operationChange);
  assert.equal(
    (operationChange.row as Record<string, unknown>).kind,
    "spraying",
  );
});

test("field worker não cria talhão", async () => {
  const denied = await pushMutations(U3, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000001005",
      entity: "field",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000001006",
        farm_id: F1,
        name: "Talhão proibido",
        area_ha: 10,
      },
    },
  ]);
  assert.equal(denied[0].status, "rejected");
  assert.equal(denied[0].code, "FORBIDDEN");
});

test("bootstrap entrega pacote completo e respeita escopo", async () => {
  const pkg = await bootstrapPackage(U1, O1);

  assert.ok(pkg.last_seq > 0);
  assert.equal(pkg.complete, true);
  assert.ok(pkg.farms.length >= 2);
  assert.ok(pkg.fields.some((row) => row.name === "Talhão 7"));
  assert.ok(pkg.animals.length >= 1);
  assert.ok(pkg.items.some((row) => row.name === "Ureia"));

  const restricted = await bootstrapPackage(U3, O1);
  assert.ok(restricted.farms.every((row) => row.id === F1));
  assert.ok(!restricted.farms.some((row) => row.id === F3));
  assert.ok(
    restricted.animals.every((row) => row.farm_id === F1),
  );
});

test("edição concorrente gera conflito e permite resolução", async () => {
  const before = await pullChanges(U1, O1, 0, null, 500);
  const latest = [...before.changes]
    .reverse()
    .find((change) => change.table === "animal" && change.id === ANIMAL1);
  assert.ok(latest);
  const baseVersion = Number(
    (latest.row as Record<string, unknown>).row_version,
  );

  const first: SyncMutation = {
    client_mutation_id: "00000000-0000-4000-8000-000000002001",
    entity: "animal_update",
    op: "insert",
    payload: {
      id: ANIMAL1,
      base_version: baseVersion,
      tag: "B001-A",
    },
  };

  const applied = await pushMutations(U1, O1, [first]);
  assert.equal(applied[0].status, "applied");

  const keys = await raw.query(
    "select key, response, jsonb_typeof(response) as response_type from idempotency_key where key = $1",
    [first.client_mutation_id],
  );
  assert.equal(keys.length, 1);
  assert.equal(
    (keys[0] as Record<string, unknown>).response_type,
    "object",
    JSON.stringify(keys[0]),
  );

  const retry = await pushMutations(U1, O1, [first]);
  assert.equal(retry[0].status, "duplicate");

  const stale: SyncMutation = {
    client_mutation_id: "00000000-0000-4000-8000-000000002002",
    entity: "animal_update",
    op: "insert",
    payload: {
      id: ANIMAL1,
      base_version: baseVersion,
      tag: "B001-B",
    },
  };

  const conflicted = await pushMutations(U1, O1, [stale]);
  assert.equal(conflicted[0].status, "conflict");
  assert.ok(conflicted[0].server);
  assert.ok(conflicted[0].conflict_id);

  const pending = await listPendingConflicts(U1, O1);
  assert.ok(pending.some((row) => row.id === conflicted[0].conflict_id));

  const restricted = await listPendingConflicts(U3, O1);
  assert.equal(restricted.length, 0);

  const resolved = await resolveConflict(
    U1,
    O1,
    conflicted[0].conflict_id!,
    "local",
  );
  assert.equal(resolved.ok, true);

  const after = await pullChanges(U1, O1, 0, null, 500);
  const newest = [...after.changes]
    .reverse()
    .find((change) => change.table === "animal" && change.id === ANIMAL1);
  assert.ok(newest);
  assert.equal((newest.row as Record<string, unknown>).tag, "B001-B");
});

test("retry com conflict_id resolve o conflito de origem", async () => {
  const before = await pullChanges(U1, O1, 0, null, 500);
  const latest = [...before.changes]
    .reverse()
    .find((change) => change.table === "animal" && change.id === ANIMAL1);
  assert.ok(latest);
  const baseVersion = Number(
    (latest.row as Record<string, unknown>).row_version,
  );

  const remote = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000002101",
      entity: "animal_update",
      op: "insert",
      payload: {
        id: ANIMAL1,
        base_version: baseVersion,
        tag: "B001-R1",
      },
    },
  ]);
  assert.equal(remote[0].status, "applied");
  const remoteVersion = Number(remote[0].server?.row_version);
  assert.ok(remoteVersion > baseVersion);

  const conflict = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000002102",
      entity: "animal_update",
      op: "insert",
      payload: {
        id: ANIMAL1,
        base_version: baseVersion,
        tag: "B001-L1",
      },
    },
  ]);
  assert.equal(conflict[0].status, "conflict");
  assert.ok(conflict[0].conflict_id);

  const retry = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000002103",
      entity: "animal_update",
      op: "insert",
      payload: {
        id: ANIMAL1,
        base_version: remoteVersion,
        tag: "B001-L1",
        conflict_id: conflict[0].conflict_id,
      },
    },
  ]);
  assert.equal(retry[0].status, "applied");

  const pending = await listPendingConflicts(U1, O1);
  assert.ok(
    !pending.some((row) => row.id === conflict[0].conflict_id),
  );
});

test("push registra sanidade com carência e reenvio é idempotente", async () => {
  const eventId = "00000000-0000-4000-8000-000000003001";

  const mutation: SyncMutation = {
    client_mutation_id: "00000000-0000-4000-8000-000000003002",
    entity: "health_event",
    op: "insert",
    payload: {
      id: eventId,
      farm_id: F1,
      animal_id: ANIMAL1,
      kind: "deworming",
      product: "Ivermectina 1%",
      dose: "1 ml/50 kg",
      withdrawal_days: 35,
    },
  };

  const applied = await pushMutations(U1, O1, [mutation]);
  assert.equal(applied[0].status, "applied");

  const retry = await pushMutations(U1, O1, [mutation]);
  assert.equal(retry[0].status, "duplicate");

  const invalid = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000003003",
      entity: "health_event",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000003004",
        farm_id: F1,
        kind: "vaccination",
        product: "Sem alvo",
      },
    },
  ]);
  assert.equal(invalid[0].status, "rejected");
  assert.equal(invalid[0].code, "VALIDATION_ERROR");

  const page = await pullChanges(U1, O1, 0, null, 500);
  const row = page.changes.find(
    (change) => change.table === "health_event" && change.id === eventId,
  );
  assert.ok(row);
  assert.equal((row.row as Record<string, unknown>).withdrawal_days, 35);
});

test("push registra reprodução e bloqueia macho", async () => {
  const event: SyncMutation = {
    client_mutation_id: "00000000-0000-4000-8000-000000004001",
    entity: "reproduction_event",
    op: "insert",
    payload: {
      id: "00000000-0000-4000-8000-000000004002",
      farm_id: F1,
      animal_id: ANIMAL1,
      kind: "insemination",
      method: "iatf",
      occurred_at: new Date().toISOString(),
    },
  };

  const applied = await pushMutations(U1, O1, [event]);
  assert.equal(applied[0].status, "applied");

  const retry = await pushMutations(U1, O1, [event]);
  assert.equal(retry[0].status, "duplicate");

  const male = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000004003",
      entity: "animal",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000004004",
        farm_id: F1,
        tag: "M001",
        sex: "male",
        category: "bull",
      },
    },
  ]);
  assert.equal(male[0].status, "applied");

  const denied = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000004005",
      entity: "reproduction_event",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000004006",
        farm_id: F1,
        animal_id: "00000000-0000-4000-8000-000000004004",
        kind: "pregnancy_check",
        result: "pregnant",
      },
    },
  ]);
  assert.equal(denied[0].status, "rejected");
  assert.equal(denied[0].code, "RULE_VIOLATION");
});

test("push registra colheita com idempotência", async () => {
  const harvestMutation: SyncMutation = {
    client_mutation_id: "00000000-0000-4000-8000-000000005001",
    entity: "harvest",
    op: "insert",
    payload: {
      id: "00000000-0000-4000-8000-000000005002",
      farm_id: F1,
      field_id: "00000000-0000-4000-8000-000000001001",
      season_label: "Soja 25/26",
      area_ha: 42.5,
      quantity: 1200,
      unit: "sc",
    },
  };

  const applied = await pushMutations(U1, O1, [harvestMutation]);
  assert.equal(applied[0].status, "applied");

  const retry = await pushMutations(U1, O1, [harvestMutation]);
  assert.equal(retry[0].status, "duplicate");

  const invalid = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000005003",
      entity: "harvest",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000005004",
        farm_id: F1,
        field_id: "00000000-0000-4000-8000-000000001001",
        season_label: "Soja 25/26",
        area_ha: 0,
        quantity: 10,
        unit: "sc",
      },
    },
  ]);
  assert.equal(invalid[0].status, "rejected");
  assert.equal(invalid[0].code, "VALIDATION_ERROR");

  const page = await pullChanges(U1, O1, 0, null, 500);
  const row = page.changes.find(
    (change) =>
      change.table === "harvest" &&
      change.id === "00000000-0000-4000-8000-000000005002",
  );
  assert.ok(row);
  assert.equal((row.row as Record<string, unknown>).season_label, "Soja 25/26");
});

test("transferência entre depósitos é atômica e idempotente", async () => {
  const secondWarehouse = "00000000-0000-4000-8000-000000006011";

  const created = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000006012",
      entity: "warehouse",
      op: "insert",
      payload: {
        id: secondWarehouse,
        farm_id: F1,
        name: "Depósito 2",
      },
    },
  ]);
  assert.equal(created[0].status, "applied");

  const transfer: SyncMutation = {
    client_mutation_id: "00000000-0000-4000-8000-000000006013",
    entity: "stock_transfer",
    op: "insert",
    payload: {
      id: "00000000-0000-4000-8000-000000006014",
      farm_id: F1,
      from_warehouse_id: "00000000-0000-4000-8000-000000000902",
      to_warehouse_id: secondWarehouse,
      item_id: "00000000-0000-4000-8000-000000000901",
      quantity: 3,
      out_id: "00000000-0000-4000-8000-000000006015",
      in_id: "00000000-0000-4000-8000-000000006016",
    },
  };

  const applied = await pushMutations(U1, O1, [transfer]);
  assert.equal(applied[0].status, "applied");

  const retry = await pushMutations(U1, O1, [transfer]);
  assert.equal(retry[0].status, "duplicate");

  const page = await pullChanges(U1, O1, 0, null, 500);
  const movementRows = page.changes.filter(
    (change) =>
      change.table === "stock_movement" &&
      (change.row as Record<string, unknown> | null)?.reference_id ===
        "00000000-0000-4000-8000-000000006014",
  );
  assert.equal(movementRows.length, 2);
});

test("contagem de inventário gera ajuste calculado no servidor", async () => {
  const count: SyncMutation = {
    client_mutation_id: "00000000-0000-4000-8000-000000006021",
    entity: "stock_count",
    op: "insert",
    payload: {
      id: "00000000-0000-4000-8000-000000006022",
      farm_id: F1,
      warehouse_id: "00000000-0000-4000-8000-000000000902",
      item_id: "00000000-0000-4000-8000-000000000901",
      counted_quantity: 100,
    },
  };

  const applied = await pushMutations(U1, O1, [count]);
  assert.equal(applied[0].status, "applied");
  assert.equal(typeof applied[0].delta, "number");

  const retry = await pushMutations(U1, O1, [count]);
  assert.equal(retry[0].status, "duplicate");

  const page = await pullChanges(U1, O1, 0, null, 500);
  const adjust = page.changes.find(
    (change) =>
      change.table === "stock_movement" &&
      change.id === "00000000-0000-4000-8000-000000006022",
  );
  assert.ok(adjust);
  assert.equal((adjust.row as Record<string, unknown>).kind, "adjust");
});

test("push registra financeiro e liquida conta", async () => {
  const accountId = "00000000-0000-4000-8000-000000007001";
  const centerId = "00000000-0000-4000-8000-000000007002";
  const entryId = "00000000-0000-4000-8000-000000007003";

  const created = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000007004",
      entity: "finance_account",
      op: "insert",
      payload: {
        id: accountId,
        name: "Conta principal",
        kind: "bank",
      },
    },
    {
      client_mutation_id: "00000000-0000-4000-8000-000000007005",
      entity: "cost_center",
      op: "insert",
      payload: {
        id: centerId,
        name: "Lavoura 25/26",
        farm_id: F1,
        field_id: "00000000-0000-4000-8000-000000001001",
        season_label: "Soja 25/26",
        kind: "field",
      },
    },
  ]);
  assert.equal(created[0].status, "applied");
  assert.equal(created[1].status, "applied");

  const entry: SyncMutation = {
    client_mutation_id: "00000000-0000-4000-8000-000000007006",
    entity: "finance_entry",
    op: "insert",
    payload: {
      id: entryId,
      farm_id: F1,
      cost_center_id: centerId,
      kind: "payable",
      description: "Adubo",
      amount_cents: 150000,
      due_date: "2026-12-10",
    },
  };

  const applied = await pushMutations(U1, O1, [entry]);
  assert.equal(applied[0].status, "applied");

  const retry = await pushMutations(U1, O1, [entry]);
  assert.equal(retry[0].status, "duplicate");

  const settle = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000007007",
      entity: "finance_settle",
      op: "insert",
      payload: { entry_id: entryId, account_id: accountId },
    },
  ]);
  assert.equal(settle[0].status, "applied");

  const page = await pullChanges(U1, O1, 0, null, 500);
  const accountRow = page.changes.find(
    (change) => change.table === "finance_account" && change.id === accountId,
  );
  assert.ok(accountRow);
  const centerRow = page.changes.find(
    (change) => change.table === "cost_center" && change.id === centerId,
  );
  assert.ok(centerRow);
  assert.equal(
    (centerRow.row as Record<string, unknown>).field_id,
    "00000000-0000-4000-8000-000000001001",
  );
  assert.equal(
    (centerRow.row as Record<string, unknown>).season_label,
    "Soja 25/26",
  );

  const latest = [...page.changes]
    .reverse()
    .find(
      (change) =>
        change.table === "finance_entry" && change.id === entryId,
    );
  assert.ok(latest);
  assert.equal((latest.row as Record<string, unknown>).status, "paid");

  const pkg = await bootstrapPackage(U1, O1);
  assert.ok(pkg.finance_accounts.some((row) => row.id === accountId));
  assert.ok(pkg.cost_centers.some((row) => row.id === centerId));
  assert.ok(pkg.finance_entries.some((row) => row.id === entryId));

  const denied = await pushMutations(U3, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000007008",
      entity: "finance_entry",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000007009",
        farm_id: F1,
        kind: "payable",
        description: "Proibido",
        amount_cents: 100,
        due_date: "2026-12-10",
      },
    },
  ]);
  assert.equal(denied[0].status, "rejected");
  assert.equal(denied[0].code, "FORBIDDEN");
});

test("centro de custo respeita escopo de fazenda e vínculo de talhão", async () => {
  const fieldId = "00000000-0000-4000-8000-000000001001";

  const deniedFarm = await pushMutations(U4, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000007101",
      entity: "cost_center",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000007102",
        name: "Fora do escopo",
        farm_id: F3,
      },
    },
  ]);
  assert.equal(deniedFarm[0].status, "rejected");
  assert.equal(deniedFarm[0].code, "FORBIDDEN");

  const deniedField = await pushMutations(U4, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000007103",
      entity: "cost_center",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000007104",
        name: "Misturado",
        farm_id: F3,
        field_id: fieldId,
      },
    },
  ]);
  assert.equal(deniedField[0].status, "rejected");
  assert.equal(deniedField[0].code, "FORBIDDEN");

  const allowed = await pushMutations(U4, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000007105",
      entity: "cost_center",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000007106",
        name: "Soja da sede",
        farm_id: F1,
        field_id: fieldId,
      },
    },
  ]);
  assert.equal(allowed[0].status, "applied");

  const page = await pullChanges(U4, O1, 0, null, 500);
  const row = page.changes.find(
    (change) =>
      change.table === "cost_center" &&
      change.id === "00000000-0000-4000-8000-000000007106",
  );
  assert.ok(row);
  assert.equal((row.row as Record<string, unknown>).field_id, fieldId);
});

test("push salva rendimento de carcaça e respeita papel", async () => {
  const first = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000008101",
      entity: "carcass_yield",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000008102",
        category: "cow",
        yield_percent: 52.5,
      },
    },
  ]);
  assert.equal(first[0].status, "applied");

  const update = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000008103",
      entity: "carcass_yield",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000008104",
        category: "cow",
        yield_percent: 54,
      },
    },
  ]);
  assert.equal(update[0].status, "applied");

  const invalid = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000008105",
      entity: "carcass_yield",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000008106",
        category: "cow",
        yield_percent: 0,
      },
    },
  ]);
  assert.equal(invalid[0].status, "rejected");
  assert.equal(invalid[0].code, "VALIDATION_ERROR");

  const denied = await pushMutations(U3, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000008107",
      entity: "carcass_yield",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000008108",
        category: "cow",
        yield_percent: 50,
      },
    },
  ]);
  assert.equal(denied[0].status, "rejected");
  assert.equal(denied[0].code, "FORBIDDEN");

  const page = await pullChanges(U1, O1, 0, null, 800);
  const latest = [...page.changes]
    .reverse()
    .find(
      (change) =>
        change.table === "carcass_yield" &&
        (change.row as Record<string, unknown> | null)?.category === "cow",
    );
  assert.ok(latest);
  assert.equal(
    Number((latest.row as Record<string, unknown>).yield_percent),
    54,
  );

  const pkg = await bootstrapPackage(U1, O1);
  assert.ok(
    pkg.carcass_yields.some(
      (row) =>
        row.category === "cow" && Number(row.yield_percent) === 54,
    ),
  );
});

test("importa extrato OFX e concilia título em aberto", async () => {
  const accountId = "00000000-0000-4000-8000-000000007001";
  const entryId = "00000000-0000-4000-8000-000000008201";
  const transactionId = "00000000-0000-4000-8000-000000008202";

  const created = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000008203",
      entity: "finance_entry",
      op: "insert",
      payload: {
        id: entryId,
        farm_id: F1,
        kind: "receivable",
        description: "Venda de bezerros",
        amount_cents: 200000,
        due_date: "2026-12-01",
      },
    },
  ]);
  assert.equal(created[0].status, "applied");

  const importMutation: SyncMutation = {
    client_mutation_id: "00000000-0000-4000-8000-000000008204",
    entity: "bank_transaction",
    op: "insert",
    payload: {
      id: transactionId,
      account_id: accountId,
      posted_at: "2026-12-05",
      amount_cents: 200000,
      memo: "Venda de bezerros",
      fitid: "OFX-1",
    },
  };

  const imported = await pushMutations(U1, O1, [importMutation]);
  assert.equal(imported[0].status, "applied");

  const retry = await pushMutations(U1, O1, [importMutation]);
  assert.equal(retry[0].status, "duplicate");

  const matchMutation: SyncMutation = {
    client_mutation_id: "00000000-0000-4000-8000-000000008205",
    entity: "bank_match",
    op: "insert",
    payload: {
      transaction_id: transactionId,
      entry_id: entryId,
    },
  };

  const matched = await pushMutations(U1, O1, [matchMutation]);
  assert.equal(matched[0].status, "applied");

  const matchRetry = await pushMutations(U1, O1, [matchMutation]);
  assert.equal(matchRetry[0].status, "duplicate");

  const ignoredTransactionId = "00000000-0000-4000-8000-000000008206";
  const ignored = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000008207",
      entity: "bank_transaction",
      op: "insert",
      payload: {
        id: ignoredTransactionId,
        account_id: accountId,
        posted_at: "2026-12-06",
        amount_cents: -500,
        fitid: "OFX-2",
      },
    },
  ]);
  assert.equal(ignored[0].status, "applied");

  const ignore = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000008208",
      entity: "bank_ignore",
      op: "insert",
      payload: { transaction_id: ignoredTransactionId },
    },
  ]);
  assert.equal(ignore[0].status, "applied");

  const denied = await pushMutations(U3, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000008209",
      entity: "bank_transaction",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000008210",
        account_id: accountId,
        posted_at: "2026-12-07",
        amount_cents: 100,
        fitid: "OFX-PROIBIDO",
      },
    },
  ]);
  assert.equal(denied[0].status, "rejected");
  assert.equal(denied[0].code, "FORBIDDEN");

  const page = await pullChanges(U1, O1, 0, null, 1500);
  const transactionRow = [...page.changes]
    .reverse()
    .find(
      (change) =>
        change.table === "bank_transaction" && change.id === transactionId,
    );
  assert.ok(transactionRow);
  assert.equal(
    (transactionRow.row as Record<string, unknown>).status,
    "matched",
  );
  assert.equal(
    (transactionRow.row as Record<string, unknown>).finance_entry_id,
    entryId,
  );

  const entryRow = [...page.changes]
    .reverse()
    .find(
      (change) => change.table === "finance_entry" && change.id === entryId,
    );
  assert.ok(entryRow);
  assert.equal((entryRow.row as Record<string, unknown>).status, "paid");

  const pkg = await bootstrapPackage(U1, O1);
  assert.ok(
    pkg.bank_transactions.some(
      (row) => row.id === transactionId && row.status === "matched",
    ),
  );
});

test("plano de vacinação sincroniza e pode ser desativado", async () => {
  const scheduleId = "00000000-0000-4000-8000-000000009101";
  const mutation: SyncMutation = {
    client_mutation_id: "00000000-0000-4000-8000-000000009102",
    entity: "health_schedule",
    op: "insert",
    payload: {
      id: scheduleId,
      farm_id: F1,
      product: "Vacina Aftosa",
      interval_days: 365,
      first_due_at: "2026-12-01",
    },
  };

  const created = await pushMutations(U1, O1, [mutation]);
  assert.equal(created[0].status, "applied");

  const retry = await pushMutations(U1, O1, [mutation]);
  assert.equal(retry[0].status, "duplicate");

  const denied = await pushMutations(U3, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000009103",
      entity: "health_schedule",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000009104",
        farm_id: F1,
        product: "Proibida",
        interval_days: 30,
        first_due_at: "2026-12-01",
      },
    },
  ]);
  assert.equal(denied[0].status, "rejected");
  assert.equal(denied[0].code, "FORBIDDEN");

  const archived = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000009105",
      entity: "health_schedule_archive",
      op: "insert",
      payload: { schedule_id: scheduleId },
    },
  ]);
  assert.equal(archived[0].status, "applied");

  const page = await pullChanges(U1, O1, 0, null, 1800);
  const latest = [...page.changes]
    .reverse()
    .find(
      (change) =>
        change.table === "health_schedule" && change.id === scheduleId,
    );
  assert.ok(latest);
  assert.equal(
    (latest.row as Record<string, unknown>).active,
    false,
  );

  const pkg = await bootstrapPackage(U1, O1);
  assert.ok(
    pkg.health_schedules.some(
      (row) => row.id === scheduleId && row.active === false,
    ),
  );
});

test("relatório agendado sincroniza, avança e desativa", async () => {
  const scheduleId = "00000000-0000-4000-8000-000000009201";
  const mutation: SyncMutation = {
    client_mutation_id: "00000000-0000-4000-8000-000000009202",
    entity: "report_schedule",
    op: "insert",
    payload: {
      id: scheduleId,
      report_key: "finance",
      frequency: "weekly",
      weekday: 1,
      next_run_at: "2026-11-23",
    },
  };

  const created = await pushMutations(U1, O1, [mutation]);
  assert.equal(created[0].status, "applied");

  const retry = await pushMutations(U1, O1, [mutation]);
  assert.equal(retry[0].status, "duplicate");

  const denied = await pushMutations(U3, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000009203",
      entity: "report_schedule",
      op: "insert",
      payload: {
        id: "00000000-0000-4000-8000-000000009204",
        report_key: "finance",
        frequency: "weekly",
        weekday: 1,
        next_run_at: "2026-11-23",
      },
    },
  ]);
  assert.equal(denied[0].status, "rejected");
  assert.equal(denied[0].code, "FORBIDDEN");

  const ran = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000009205",
      entity: "report_schedule_run",
      op: "insert",
      payload: { schedule_id: scheduleId },
    },
  ]);
  assert.equal(ran[0].status, "applied");

  const page = await pullChanges(U1, O1, 0, null, 2000);
  const latest = [...page.changes]
    .reverse()
    .find(
      (change) =>
        change.table === "report_schedule" && change.id === scheduleId,
    );
  assert.ok(latest);
  const row = latest.row as Record<string, unknown>;
  assert.ok(row.last_run_at);
  assert.ok(String(row.next_run_at) > String(row.last_run_at));
  assert.equal(row.active, true);

  const archived = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000009206",
      entity: "report_schedule_archive",
      op: "insert",
      payload: { schedule_id: scheduleId },
    },
  ]);
  assert.equal(archived[0].status, "applied");

  const after = await pullChanges(U1, O1, 0, null, 2000);
  const latestAfter = [...after.changes]
    .reverse()
    .find(
      (change) =>
        change.table === "report_schedule" && change.id === scheduleId,
    );
  assert.ok(latestAfter);
  assert.equal(
    (latestAfter.row as Record<string, unknown>).active,
    false,
  );

  const pkg = await bootstrapPackage(U1, O1);
  assert.ok(
    pkg.report_schedules.some((item) => item.id === scheduleId),
  );
});

test("RBAC: financeiro e centro de outra fazenda não vazam no sync", async () => {
  const centerId = "00000000-0000-4000-8000-000000009301";
  const created = await pushMutations(U1, O1, [
    {
      client_mutation_id: "00000000-0000-4000-8000-000000009302",
      entity: "cost_center",
      op: "insert",
      payload: {
        id: centerId,
        farm_id: F3,
        name: "Centro Fazenda 3",
        kind: "general",
      },
    },
  ]);
  assert.equal(created[0].status, "applied");

  const worker = await bootstrapPackage(U3, O1);
  assert.equal(worker.finance_accounts.length, 0);
  assert.equal(worker.finance_entries.length, 0);
  assert.equal(worker.cost_centers.length, 0);
  assert.equal(worker.bank_transactions.length, 0);

  const workerPull = await pullChanges(U3, O1, 0, null, 2500);
  assert.equal(
    workerPull.changes.some((change) =>
      [
        "finance_account",
        "finance_entry",
        "cost_center",
        "bank_transaction",
        "carcass_yield",
        "report_schedule",
        "invitation",
        "membership",
        "membership_farm",
      ].includes(change.table),
    ),
    false,
  );

  const restricted = await bootstrapPackage(U4, O1);
  assert.equal(
    restricted.cost_centers.some((row) => row.id === centerId),
    false,
  );
});

test("pull entrega o change feed em ordem e apenas da organização", async () => {
  const page = await pullChanges(U1, O1, 0, null, 500);

  assert.ok(page.changes.length > 0);
  assert.equal(page.has_more, false);
  assert.ok(page.changes.every((change) => change.seq > 0));

  const seqs = page.changes.map((change) => change.seq);
  assert.deepEqual(seqs, [...seqs].sort((a, b) => a - b));

  const weighingChange = page.changes.find(
    (change) => change.table === "weighing",
  );
  assert.ok(weighingChange);
  assert.equal(weighingChange.op, "I");

  const foreign = await pullChanges(U2, O2, 0, null, 500);
  assert.ok(foreign.changes.every((change) => change.seq > 0));
  assert.ok(
    !foreign.changes.some(
      (change) =>
        change.id === "00000000-0000-4000-8000-000000000501",
    ),
  );
});

test("pull respeita o cursor since", async () => {
  const all = await pullChanges(U1, O1, 0, null, 500);
  const cursor = all.changes[all.changes.length - 1].seq;

  const empty = await pullChanges(U1, O1, cursor, null, 500);
  assert.equal(empty.changes.length, 0);
  assert.equal(empty.next_seq, cursor);
});

test("pull não expõe fazenda fora do escopo do membro", async () => {
  const restricted = await pullChanges(U3, O1, 0, null, 500);

  assert.ok(
    restricted.changes.some(
      (change) => change.table === "farm" && change.id === F1,
    ),
  );
  assert.ok(
    !restricted.changes.some(
      (change) => change.table === "farm" && change.id === F3,
    ),
  );
});

test("segurança: convite não pode conceder papel de proprietário", async () => {
  await assert.rejects(
    raw.exec(`
      insert into invitation
        (id, org_id, email, role, token_hash, invited_by, expires_at)
      values
        ('00000000-0000-4000-8000-00000000e001', '${O1}',
         'owner-invite@teste.local', 'owner', 'token-owner-invite', '${U1}',
         now() + interval '7 days')
    `),
  );
});

test("RLS: field_worker lê apenas o próprio vínculo de equipe", async () => {
  const rows = await asUser(U3, (db) => db.select().from(membership));
  assert.ok(rows.length >= 1);
  assert.ok(rows.every((row) => row.userId === U3));

  const users = await asUser(U3, (db) =>
    db.select({ id: appUser.id }).from(appUser),
  );
  assert.deepEqual(users.map((row) => row.id), [U3]);
});
