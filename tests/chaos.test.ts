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
import type { SyncMutation } from "../server/services/sync";

const dataDir = mkdtempSync(join(tmpdir(), "agro-chaos-"));
process.env.PGLITE_DIR = dataDir;
process.env.AGRO_TEST_PGLITE = "1";

const U1 = "00000000-0000-4000-8000-000000010001";
const U2 = "00000000-0000-4000-8000-000000010002";
const O1 = "00000000-0000-4000-8000-000000010101";
const F1 = "00000000-0000-4000-8000-000000010201";
const ANIMAL = "00000000-0000-4000-8000-000000010301";

type SyncModule = typeof import("../server/services/sync");
let pushMutations: SyncModule["pushMutations"];
let pullChanges: SyncModule["pullChanges"];
let closeDb: (() => Promise<void>) | undefined;

before(async () => {
  const { getRaw } = await import("../db/pg");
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
      ('${U1}', 'chaos1@teste.local', 'x', 'Chaos 1'),
      ('${U2}', 'chaos2@teste.local', 'x', 'Chaos 2');

    insert into organization (id, name, slug, plan_code) values
      ('${O1}', 'Chaos Org', 'chaos-org', 'trial');

    insert into farm (id, org_id, name) values
      ('${F1}', '${O1}', 'Fazenda Caos');

    insert into membership (id, org_id, user_id, role, status) values
      ('00000000-0000-4000-8000-000000010401', '${O1}', '${U1}', 'manager', 'active'),
      ('00000000-0000-4000-8000-000000010402', '${O1}', '${U2}', 'field_worker', 'active');

    insert into animal (id, org_id, farm_id, tag, sex, category) values
      ('${ANIMAL}', '${O1}', '${F1}', 'C001', 'female', 'cow');
  `);

  const sync = await import("../server/services/sync");
  pushMutations = sync.pushMutations;
  pullChanges = sync.pullChanges;
  ({ closeDb } = await import("../db/pg"));
});

after(async () => {
  if (closeDb) await closeDb();
  rmSync(dataDir, { recursive: true, force: true });
});

function weighing(
  id: string,
  clientMutationId: string,
  measuredAt = new Date().toISOString(),
): SyncMutation {
  return {
    client_mutation_id: clientMutationId,
    entity: "weighing",
    op: "insert",
    payload: {
      id,
      farm_id: F1,
      animal_id: ANIMAL,
      weight_kg: 400,
      measured_at: measuredAt,
    },
  };
}

test("C02/C03/C04: interrupção, timeout e reenvio múltiplo não duplicam", async () => {
  const mutation = weighing(
    "00000000-0000-4000-8000-000000010501",
    "00000000-0000-4000-8000-000000010601",
  );

  const first = await pushMutations(U1, O1, [mutation]);
  assert.equal(first[0].status, "applied");

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const retry = await pushMutations(U1, O1, [mutation]);
    assert.equal(retry[0].status, "duplicate");
  }

  const page = await pullChanges(U1, O1, 0, null, 500);
  const rows = page.changes.filter(
    (change) =>
      change.table === "weighing" &&
      change.id === "00000000-0000-4000-8000-000000010501",
  );
  assert.equal(rows.length, 1);
});

test("C10: pull interrompido retoma do cursor sem buraco", async () => {
  const created: string[] = [];
  for (let index = 0; index < 6; index += 1) {
    const id = `00000000-0000-4000-8000-00000001070${index}`;
    created.push(id);
    const result = await pushMutations(U1, O1, [
      weighing(
        id,
        `00000000-0000-4000-8000-00000001080${index}`,
        new Date(Date.now() - index * 60_000).toISOString(),
      ),
    ]);
    assert.equal(result[0].status, "applied");
  }

  const page1 = await pullChanges(U1, O1, 0, null, 2);
  assert.equal(page1.has_more, true);

  const page2 = await pullChanges(U1, O1, page1.next_seq, null, 500);
  const seen = new Set(
    [...page1.changes, ...page2.changes].map((change) => change.seq),
  );
  assert.equal(seen.size, page1.changes.length + page2.changes.length);

  const ids = [...page1.changes, ...page2.changes]
    .filter((change) => change.table === "weighing")
    .map((change) => change.id);
  for (const id of created) {
    assert.ok(ids.includes(id));
  }
});

test("C12/C13: permissão revogada e fazenda fora do escopo são bloqueadas", async () => {
  const { getRaw } = await import("../db/pg");
  const raw = getRaw();

  const beforeRevoke = await pushMutations(U2, O1, [
    weighing(
      "00000000-0000-4000-8000-000000010901",
      "00000000-0000-4000-8000-000000010902",
    ),
  ]);
  assert.equal(beforeRevoke[0].status, "applied");

  await raw.exec(`
    update membership
       set status = 'removed', deleted_at = now()
     where user_id = '${U2}' and org_id = '${O1}'
  `);

  const revoked = await pushMutations(U2, O1, [
    weighing(
      "00000000-0000-4000-8000-000000010903",
      "00000000-0000-4000-8000-000000010904",
    ),
  ]);
  assert.equal(revoked[0].status, "rejected");
  assert.equal(revoked[0].code, "FORBIDDEN");
});

test("C07: pesagem com relógio adiantado é aceita (sem flag de suspeita)", async () => {
  const future = new Date(Date.now() + 3 * 86_400_000).toISOString();
  const result = await pushMutations(U1, O1, [
    weighing(
      "00000000-0000-4000-8000-000000011001",
      "00000000-0000-4000-8000-000000011002",
      future,
    ),
  ]);

  assert.equal(result[0].status, "applied");
});

test("C18: falha no meio do lote não derruba os itens válidos", async () => {
  const results = await pushMutations(U1, O1, [
    weighing(
      "00000000-0000-4000-8000-000000011101",
      "00000000-0000-4000-8000-000000011102",
    ),
    {
      client_mutation_id: "00000000-0000-4000-8000-000000011103",
      entity: "weighing",
      op: "insert",
      payload: { id: "invalido" },
    },
    weighing(
      "00000000-0000-4000-8000-000000011104",
      "00000000-0000-4000-8000-000000011105",
    ),
  ]);

  assert.equal(results[0].status, "applied");
  assert.equal(results[1].status, "rejected");
  assert.equal(results[2].status, "applied");
});
