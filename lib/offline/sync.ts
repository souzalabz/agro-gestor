import { getOfflineDb, type AgroDB, type LocalNote, type OutboxItem } from "./db";
import { uuidv7 } from "../uuid";

export type SyncSnapshot = {
  pending: number;
  lastSyncAt: string | null;
  error: string | null;
  online: boolean;
};

type ChangeRow = {
  seq: number;
  table: string;
  op: string;
  id: string;
  row: Record<string, unknown> | null;
};

type PushResult = {
  client_mutation_id: string;
  status: "applied" | "duplicate" | "rejected";
  id?: string;
  code?: string;
};

let running = false;

function isOnline(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

function emit(snapshot: SyncSnapshot): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<SyncSnapshot>("agro:sync", { detail: snapshot }),
  );
}

export async function getSyncSnapshot(): Promise<SyncSnapshot> {
  const db = getOfflineDb();
  const [pending, lastSyncAt, lastError] = await Promise.all([
    db.outbox.count(),
    db.meta.get("lastSyncAt"),
    db.meta.get("lastError"),
  ]);

  return {
    pending,
    lastSyncAt: lastSyncAt?.value ?? null,
    error: lastError?.value ?? null,
    online: isOnline(),
  };
}

export async function recordFieldNote(input: {
  farmId: string;
  body: string;
}): Promise<string> {
  const db = getOfflineDb();
  const id = uuidv7();
  const observedAt = new Date().toISOString();

  const note: LocalNote = {
    id,
    farm_id: input.farmId,
    field_id: null,
    body: input.body,
    observed_at: observedAt,
    latitude: null,
    longitude: null,
    sync_state: "pending",
  };

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "field_note",
    op: "insert",
    payload: {
      id,
      farm_id: input.farmId,
      body: input.body,
      observed_at: observedAt,
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.notes, db.outbox, async () => {
    await db.notes.put(note);
    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

async function flushPush(db: AgroDB): Promise<void> {
  const all = await db.outbox.toArray();
  const batch = all
    .filter(
      (item) =>
        item.status === "pending" ||
        (item.status === "error" && item.attempts < 5),
    )
    .sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))
    .slice(0, 50);

  if (batch.length === 0) return;

  const response = await fetch("/api/v1/sync/push", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      mutations: batch.map((item) => ({
        client_mutation_id: item.client_mutation_id,
        entity: item.entity,
        op: item.op,
        payload: item.payload,
      })),
    }),
  });

  if (!response.ok) {
    throw new Error(`push ${response.status}`);
  }

  const data = (await response.json()) as { results?: PushResult[] };
  const results = data.results ?? [];

  for (const result of results) {
    const item = batch.find(
      (candidate) =>
        candidate.client_mutation_id === result.client_mutation_id,
    );
    if (!item || item.seq === undefined) continue;

    const noteId =
      typeof item.payload.id === "string" ? item.payload.id : null;

    if (result.status === "applied" || result.status === "duplicate") {
      await db.outbox.delete(item.seq);
      if (noteId) {
        await db.notes.update(noteId, { sync_state: "synced" });
      }
      continue;
    }

    await db.outbox.update(item.seq, {
      status: "error",
      attempts: item.attempts + 1,
      last_error: result.code ?? "REJECTED",
    });
    if (noteId) {
      await db.notes.update(noteId, { sync_state: "error" });
    }
  }
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function asNullableText(value: unknown): string | null {
  return value === null || value === undefined || value === ""
    ? null
    : String(value);
}

async function applyChanges(db: AgroDB, changes: ChangeRow[]): Promise<void> {
  await db.transaction(
    "rw",
    db.farms,
    db.fields,
    db.pastures,
    db.notes,
    async () => {
      for (const change of changes) {
        const row = change.row;
        const deleted =
          change.op === "D" || !row || Boolean(row.deleted_at);

        switch (change.table) {
          case "farm":
            if (deleted) {
              await db.farms.delete(change.id);
            } else {
              await db.farms.put({
                id: change.id,
                name: asText(row?.name),
                city: asNullableText(row?.city),
                state: asNullableText(row?.state),
                total_area_ha: asNullableText(row?.total_area_ha),
              });
            }
            break;
          case "field":
            if (deleted) {
              await db.fields.delete(change.id);
            } else {
              await db.fields.put({
                id: change.id,
                farm_id: asText(row?.farm_id),
                name: asText(row?.name),
              });
            }
            break;
          case "pasture":
            if (deleted) {
              await db.pastures.delete(change.id);
            } else {
              await db.pastures.put({
                id: change.id,
                farm_id: asText(row?.farm_id),
                name: asText(row?.name),
              });
            }
            break;
          case "field_note":
            if (deleted) {
              await db.notes.delete(change.id);
            } else {
              await db.notes.put({
                id: change.id,
                farm_id: asText(row?.farm_id),
                field_id: asNullableText(row?.field_id),
                body: asText(row?.body),
                observed_at: asText(row?.observed_at),
                latitude: asNullableText(row?.latitude),
                longitude: asNullableText(row?.longitude),
                sync_state: "synced",
              });
            }
            break;
          default:
            break;
        }
      }
    },
  );
}

async function pullChanges(db: AgroDB): Promise<void> {
  let cursor = Number((await db.meta.get("lastSeq"))?.value ?? "0");
  if (!Number.isFinite(cursor) || cursor < 0) cursor = 0;

  for (let page = 0; page < 50; page += 1) {
    const response = await fetch(
      `/api/v1/sync/pull?since=${cursor}&limit=200`,
    );
    if (!response.ok) throw new Error(`pull ${response.status}`);

    const data = (await response.json()) as {
      changes: ChangeRow[];
      next_seq: number;
      has_more: boolean;
    };

    await applyChanges(db, data.changes);
    cursor = data.next_seq;
    await db.meta.put({ key: "lastSeq", value: String(cursor) });

    if (!data.has_more) break;
  }
}

export async function syncNow(): Promise<SyncSnapshot> {
  if (running) return getSyncSnapshot();

  if (!isOnline()) {
    const snapshot = await getSyncSnapshot();
    emit({ ...snapshot, online: false });
    return { ...snapshot, online: false };
  }

  running = true;
  const db = getOfflineDb();

  try {
    await flushPush(db);
    await pullChanges(db);
    await db.meta.put({
      key: "lastSyncAt",
      value: new Date().toISOString(),
    });
    await db.meta.put({ key: "lastError", value: "" });
  } catch {
    await db.meta.put({
      key: "lastError",
      value: "Não foi possível sincronizar agora.",
    });
  } finally {
    running = false;
  }

  const snapshot = await getSyncSnapshot();
  emit(snapshot);
  return snapshot;
}

export async function clearOfflineData(): Promise<void> {
  if (typeof window === "undefined") return;
  const db = getOfflineDb();
  await Promise.all([
    db.farms.clear(),
    db.fields.clear(),
    db.pastures.clear(),
    db.notes.clear(),
    db.outbox.clear(),
    db.meta.clear(),
  ]);
}

export async function resetLocalData(): Promise<SyncSnapshot> {  const db = getOfflineDb();
  await db.transaction(
    "rw",
    db.farms,
    db.fields,
    db.pastures,
    db.notes,
    db.meta,
    async () => {
      await Promise.all([
        db.farms.clear(),
        db.fields.clear(),
        db.pastures.clear(),
        db.notes.clear(),
      ]);
      await db.meta.put({ key: "lastSeq", value: "0" });
    },
  );

  return syncNow();
}
