import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import test, { before } from "node:test";
import Dexie from "dexie";
import { AgroDB, getOfflineDb } from "../lib/offline/db";
import { uuidv7 } from "../lib/uuid";

type SyncModule = typeof import("../lib/offline/sync");
let sync: SyncModule;

const fakeWindow = {
  dispatchEvent: () => true,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
};

before(async () => {
  Object.defineProperty(globalThis, "window", {
    value: fakeWindow,
    configurable: true,
  });
  try {
    Object.defineProperty(globalThis, "navigator", {
      value: { onLine: true },
      configurable: true,
    });
  } catch {
    // Node pode expor navigator somente leitura; os testes seguem online.
  }

  sync = await import("../lib/offline/sync");
});

async function addOutboxItem(db: AgroDB, entity: "field_note" | "animal") {
  await db.outbox.add({
    id: uuidv7(),
    entity,
    op: "insert",
    payload: {
      id: uuidv7(),
      farm_id: "00000000-0000-4000-8000-000000000001",
      body: "teste",
      observed_at: new Date().toISOString(),
      tag: "X1",
      sex: "female",
      category: "cow",
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  });
}

test("C20: migração local v3 → v13 preserva dados e cria novos stores", async () => {
  const legacy = new Dexie("agrogestor");
  legacy.version(3).stores({
    farms: "id, name",
    fields: "id, farm_id",
    pastures: "id, farm_id",
    notes: "id, farm_id, observed_at, sync_state",
    outbox: "++seq, client_mutation_id, status",
    meta: "key",
    lots: "id, farm_id, name",
    animals: "id, farm_id, lot_id, tag",
    weighings: "id, animal_id, measured_at",
    items: "id, name",
    warehouses: "id, farm_id, name",
    stockMovements: "id, item_id, warehouse_id, occurred_at",
  });
  await legacy.open();
  await legacy.table("farms").put({ id: "legacy-farm", name: "Fazenda legada" });
  await legacy.table("outbox").add({
    entity: "field_note",
    op: "insert",
    payload: {},
    client_mutation_id: "legacy-mutation",
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  });
  legacy.close();

  const upgraded = new AgroDB();
  await upgraded.open();
  assert.equal(upgraded.verno, 13);
  assert.equal(await upgraded.table("farms").count(), 1);
  assert.equal(await upgraded.table("outbox").count(), 1);
  assert.equal(await upgraded.table("operations").count(), 0);
  assert.equal(await upgraded.table("healthEvents").count(), 0);
  assert.equal(await upgraded.table("reproductionEvents").count(), 0);
  assert.equal(await upgraded.table("harvests").count(), 0);
  assert.equal(await upgraded.table("financeAccounts").count(), 0);
  assert.equal(await upgraded.table("costCenters").count(), 0);
  assert.equal(await upgraded.table("financeEntries").count(), 0);
  assert.equal(await upgraded.table("carcassYields").count(), 0);
  assert.equal(await upgraded.table("bankTransactions").count(), 0);
  assert.equal(await upgraded.table("machines").count(), 0);
  assert.equal(await upgraded.table("machineLogs").count(), 0);
  assert.equal(await upgraded.table("healthSchedules").count(), 0);
  assert.equal(await upgraded.table("reportSchedules").count(), 0);
  upgraded.close();
});

test("C09: fila sobrevive a fechar e reabrir o app", async () => {
  const first = new AgroDB();
  await first.open();
  await first.outbox.clear();
  await addOutboxItem(first, "field_note");
  const queued = await first.outbox.count();
  first.close();

  const reopened = new AgroDB();
  await reopened.open();
  assert.equal(queued, 1);
  assert.equal(await reopened.outbox.count(), 1);
  reopened.close();
});

test("C01/C17: falha de rede mantém a fila e não perde o item", async () => {
  const offline = await import("../lib/offline/db");
  const database = offline.getOfflineDb();
  await database.outbox.clear();

  const originalFetch = globalThis.fetch;
  let failPush = true;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.includes("/api/v1/sync/push")) {
      if (failPush) throw new Error("network down");
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        mutations: Array<{ client_mutation_id: string; payload: { id: string } }>;
      };
      return new Response(
        JSON.stringify({
          results: body.mutations.map((mutation) => ({
            client_mutation_id: mutation.client_mutation_id,
            status: "applied",
            id: mutation.payload.id,
          })),
        }),
        { status: 207, headers: { "content-type": "application/json" } },
      );
    }

    const since = Number(new URL(url, "http://localhost").searchParams.get("since") ?? 0);
    return new Response(
      JSON.stringify({ changes: [], next_seq: since, has_more: false }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;

  await addOutboxItem(database, "field_note");

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const snapshot = await sync.syncNow();
    assert.equal(snapshot.pending, 1);
    assert.ok(snapshot.error);
  }

  failPush = false;
  const recovered = await sync.syncNow();
  assert.equal(recovered.pending, 0);
  assert.equal(await database.outbox.count(), 0);

  globalThis.fetch = originalFetch;
});

test("C19: dois gatilhos simultâneos não duplicam o envio", async () => {
  const offline = await import("../lib/offline/db");
  const database = offline.getOfflineDb();
  await database.outbox.clear();

  const originalFetch = globalThis.fetch;
  let pushCalls = 0;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.includes("/api/v1/sync/push")) {
      pushCalls += 1;
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        mutations: Array<{ client_mutation_id: string; payload: { id: string } }>;
      };
      return new Response(
        JSON.stringify({
          results: body.mutations.map((mutation) => ({
            client_mutation_id: mutation.client_mutation_id,
            status: "applied",
            id: mutation.payload.id,
          })),
        }),
        { status: 207, headers: { "content-type": "application/json" } },
      );
    }

    const since = Number(new URL(url, "http://localhost").searchParams.get("since") ?? 0);
    return new Response(
      JSON.stringify({ changes: [], next_seq: since, has_more: false }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;

  await addOutboxItem(database, "field_note");
  await addOutboxItem(database, "animal");

  await Promise.all([sync.syncNow(), sync.syncNow()]);

  assert.equal(pushCalls, 1);
  assert.equal(await database.outbox.count(), 0);

  globalThis.fetch = originalFetch;
});

test("C16: logout limpa a fila local (dispositivo compartilhado)", async () => {
  const offline = await import("../lib/offline/db");
  const database = offline.getOfflineDb();
  await addOutboxItem(database, "field_note");
  await addOutboxItem(database, "animal");

  await sync.clearOfflineData();

  assert.equal(await database.outbox.count(), 0);
  assert.equal(await database.farms.count(), 0);
});

test("C21: troca de usuário/organização limpa o cache offline", async () => {
  const database = getOfflineDb();
  await sync.clearOfflineData();

  await database.farms.put({
    id: "00000000-0000-4000-8000-0000000000f1",
    name: "Fazenda A",
    city: null,
    state: null,
    total_area_ha: null,
  });
  await database.meta.put({
    key: "offlineScope",
    value: "user-a:org-a",
  });

  assert.equal(await sync.ensureOfflineScope("user-a", "org-a"), false);
  assert.equal(await sync.ensureOfflineScope("user-b", "org-a"), true);
  assert.equal(await database.farms.count(), 0);
  assert.equal(
    (await database.meta.get("offlineScope"))?.value,
    "user-b:org-a",
  );

  await database.delete();
});
