import {
  getOfflineDb,
  type AgroDB,
  type AnimalCategory,
  type AnimalSex,
  type FinanceKind,
  type HarvestUnit,
  type HealthKind,
  type LocalNote,
  type MachineKind,
  type MachineLogKind,
  type OutboxItem,
  type ReproKind,
} from "./db";
import { uuidv7 } from "../uuid";
import { advanceReportDate, localDateOnly } from "../report-schedule";

export type SyncSnapshot = {
  pending: number;
  conflicts: number;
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
  status: "applied" | "duplicate" | "rejected" | "conflict";
  id?: string;
  code?: string;
  server?: Record<string, unknown>;
  conflict_id?: string;
};

type BootstrapPayload = {
  last_seq: number;
  complete: boolean;
  farms?: Row[];
  fields?: Row[];
  pastures?: Row[];
  lots?: Row[];
  animals?: Row[];
  items?: Row[];
  warehouses?: Row[];
  weighings?: Row[];
  stock_movements?: Row[];
  field_operations?: Row[];
  field_notes?: Row[];
  health_events?: Row[];
  reproduction_events?: Row[];
  harvests?: Row[];
  finance_accounts?: Row[];
  cost_centers?: Row[];
  finance_entries?: Row[];
  carcass_yields?: Row[];
  bank_transactions?: Row[];
  machines?: Row[];
  machine_logs?: Row[];
  health_schedules?: Row[];
  report_schedules?: Row[];
};

type Row = Record<string, unknown>;

let running = false;
let clearing = false;
let queued = false;
let bootstrapping = false;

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
  const [pending, conflicts, lastSyncAt, lastError] = await Promise.all([
    db.outbox.count(),
    db.outbox.where("status").equals("conflict").count(),
    db.meta.get("lastSyncAt"),
    db.meta.get("lastError"),
  ]);

  return {
    pending,
    conflicts,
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

export async function recordAnimal(input: {
  farmId: string;
  tag: string;
  sex: AnimalSex;
  category: AnimalCategory;
  birthDate?: string | null;
}): Promise<string> {
  const db = getOfflineDb();
  const id = uuidv7();
  const birthDate = input.birthDate?.trim() ? input.birthDate : null;

  const animal = {
    id,
    farm_id: input.farmId,
    lot_id: null,
    tag: input.tag.trim(),
    sex: input.sex,
    category: input.category,
    birth_date: birthDate,
    status: "active",
    row_version: 1,
  };

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "animal",
    op: "insert",
    payload: {
      id,
      farm_id: input.farmId,
      tag: animal.tag,
      sex: input.sex,
      category: input.category,
      ...(birthDate ? { birth_date: birthDate } : {}),
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.animals, db.outbox, async () => {
    await db.animals.put(animal);
    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

export async function recordWeighing(input: {
  farmId: string;
  animalId: string;
  weightKg: number;
}): Promise<string> {  const db = getOfflineDb();
  const id = uuidv7();
  const measuredAt = new Date().toISOString();

  const weighing = {
    id,
    farm_id: input.farmId,
    animal_id: input.animalId,
    weight_kg: String(input.weightKg),
    measured_at: measuredAt,
  };

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "weighing",
    op: "insert",
    payload: {
      id,
      farm_id: input.farmId,
      animal_id: input.animalId,
      weight_kg: input.weightKg,
      measured_at: measuredAt,
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.weighings, db.outbox, async () => {
    await db.weighings.put(weighing);
    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

export async function recordLot(input: {
  farmId: string;
  name: string;
}): Promise<string> {
  const db = getOfflineDb();
  const id = uuidv7();
  const name = input.name.trim();

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "lot",
    op: "insert",
    payload: { id, farm_id: input.farmId, name },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.lots, db.outbox, async () => {
    await db.lots.put({ id, farm_id: input.farmId, name });
    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

export async function moveAnimal(input: {
  farmId: string;
  animalId: string;
  lotId: string;
}): Promise<string> {
  const db = getOfflineDb();
  const id = uuidv7();
  const movedAt = new Date().toISOString();

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "animal_move",
    op: "insert",
    payload: {
      id,
      farm_id: input.farmId,
      animal_id: input.animalId,
      lot_id: input.lotId,
      moved_at: movedAt,
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.animals, db.outbox, async () => {
    const animalRow = await db.animals.get(input.animalId);
    if (animalRow) {
      await db.animals.put({ ...animalRow, lot_id: input.lotId });
    }
    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

export async function recordItem(input: {
  name: string;
  unit: string;
  minStock?: number | null;
}): Promise<string> {
  const db = getOfflineDb();
  const id = uuidv7();
  const name = input.name.trim();
  const minStock =
    input.minStock === null || input.minStock === undefined
      ? null
      : String(input.minStock);

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "item",
    op: "insert",
    payload: {
      id,
      name,
      unit: input.unit,
      kind: "input",
      ...(minStock !== null ? { min_stock: minStock } : {}),
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.items, db.outbox, async () => {
    await db.items.put({
      id,
      name,
      unit: input.unit,
      kind: "input",
      min_stock: minStock,
    });
    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

export async function recordWarehouse(input: {
  farmId: string;
  name: string;
}): Promise<string> {
  const db = getOfflineDb();
  const id = uuidv7();
  const name = input.name.trim();

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "warehouse",
    op: "insert",
    payload: { id, farm_id: input.farmId, name },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.warehouses, db.outbox, async () => {
    await db.warehouses.put({ id, farm_id: input.farmId, name });
    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

export async function recordField(input: {
  farmId: string;
  name: string;
  areaHa: number;
  notes?: string | null;
}): Promise<string> {
  const db = getOfflineDb();
  const id = uuidv7();
  const name = input.name.trim();

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "field",
    op: "insert",
    payload: {
      id,
      farm_id: input.farmId,
      name,
      area_ha: input.areaHa,
      ...(input.notes ? { notes: input.notes } : {}),
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.fields, db.outbox, async () => {
    await db.fields.put({
      id,
      farm_id: input.farmId,
      name,
      area_ha: String(input.areaHa),
    });
    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

export async function recordFieldOperation(input: {
  farmId: string;
  fieldId: string;
  kind: string;
  areaHa?: number | null;
  notes?: string | null;
}): Promise<string> {
  const db = getOfflineDb();
  const id = uuidv7();
  const startedAt = new Date().toISOString();

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "field_operation",
    op: "insert",
    payload: {
      id,
      farm_id: input.farmId,
      field_id: input.fieldId,
      kind: input.kind,
      started_at: startedAt,
      ...(input.areaHa ? { area_ha: input.areaHa } : {}),
      ...(input.notes ? { notes: input.notes } : {}),
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.operations, db.outbox, async () => {
    await db.operations.put({
      id,
      farm_id: input.farmId,
      field_id: input.fieldId,
      kind: input.kind,
      area_ha: input.areaHa ? String(input.areaHa) : null,
      started_at: startedAt,
      notes: input.notes ?? null,
    });
    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

export async function recordStockMovement(input: {
  farmId: string;
  warehouseId: string;
  itemId: string;
  quantity: number;
  kind?: "in" | "out";
  unitCostCents?: number | null;
  reason?: string | null;
}): Promise<string> {
  const db = getOfflineDb();
  const id = uuidv7();
  const occurredAt = new Date().toISOString();
  const kind = input.kind ?? "out";
  const reason = input.reason?.trim() ? input.reason.trim() : null;
  const unitCostCents = input.unitCostCents ?? null;

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "stock_movement",
    op: "insert",
    payload: {
      id,
      farm_id: input.farmId,
      warehouse_id: input.warehouseId,
      item_id: input.itemId,
      kind,
      quantity: input.quantity,
      occurred_at: occurredAt,
      ...(unitCostCents !== null ? { unit_cost_cents: unitCostCents } : {}),
      ...(reason ? { reason } : {}),
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.stockMovements, db.outbox, async () => {
    await db.stockMovements.put({
      id,
      farm_id: input.farmId,
      warehouse_id: input.warehouseId,
      item_id: input.itemId,
      kind,
      quantity: String(input.quantity),
      occurred_at: occurredAt,
      reason,
      unit_cost_cents: unitCostCents,
    });
    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

export async function recordStockTransfer(input: {
  farmId: string;
  fromWarehouseId: string;
  toWarehouseId: string;
  itemId: string;
  quantity: number;
  reason?: string | null;
}): Promise<string> {
  const db = getOfflineDb();
  const id = uuidv7();
  const outId = uuidv7();
  const inId = uuidv7();
  const occurredAt = new Date().toISOString();
  const reason = input.reason?.trim() ? input.reason.trim() : "Transferência";

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "stock_transfer",
    op: "insert",
    payload: {
      id,
      farm_id: input.farmId,
      from_warehouse_id: input.fromWarehouseId,
      to_warehouse_id: input.toWarehouseId,
      item_id: input.itemId,
      quantity: input.quantity,
      occurred_at: occurredAt,
      out_id: outId,
      in_id: inId,
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.stockMovements, db.outbox, async () => {
    await db.stockMovements.bulkPut([
      {
        id: outId,
        farm_id: input.farmId,
        warehouse_id: input.fromWarehouseId,
        item_id: input.itemId,
        kind: "transfer_out",
        quantity: String(input.quantity),
        occurred_at: occurredAt,
        reason,
        unit_cost_cents: null,
      },
      {
        id: inId,
        farm_id: input.farmId,
        warehouse_id: input.toWarehouseId,
        item_id: input.itemId,
        kind: "transfer_in",
        quantity: String(input.quantity),
        occurred_at: occurredAt,
        reason,
        unit_cost_cents: null,
      },
    ]);
    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

function signedBalance(
  movements: Array<{
    warehouse_id: string;
    item_id: string;
    kind: string;
    quantity: string;
  }>,
  warehouseId: string,
  itemId: string,
): number {
  return movements
    .filter(
      (movement) =>
        movement.warehouse_id === warehouseId &&
        movement.item_id === itemId,
    )
    .reduce((total, movement) => {
      const value = Number(movement.quantity);
      if (!Number.isFinite(value)) return total;
      if (movement.kind === "out" || movement.kind === "transfer_out") {
        return total - value;
      }
      return total + value;
    }, 0);
}

export async function recordStockCount(input: {
  farmId: string;
  warehouseId: string;
  itemId: string;
  countedQuantity: number;
  reason?: string | null;
}): Promise<{ id: string; delta: number }> {
  const db = getOfflineDb();
  const id = uuidv7();
  const occurredAt = new Date().toISOString();
  const reason = input.reason?.trim() ? input.reason.trim() : "Inventário";

  const movements = await db.stockMovements.toArray();
  const delta =
    input.countedQuantity - signedBalance(movements, input.warehouseId, input.itemId);

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "stock_count",
    op: "insert",
    payload: {
      id,
      farm_id: input.farmId,
      warehouse_id: input.warehouseId,
      item_id: input.itemId,
      counted_quantity: input.countedQuantity,
      occurred_at: occurredAt,
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.stockMovements, db.outbox, async () => {
    if (Math.abs(delta) >= 0.0005) {
      await db.stockMovements.put({
        id,
        farm_id: input.farmId,
        warehouse_id: input.warehouseId,
        item_id: input.itemId,
        kind: "adjust",
        quantity: String(delta),
        occurred_at: occurredAt,
        reason,
        unit_cost_cents: null,
      });
    }
    await db.outbox.add(item);
  });

  void syncNow();
  return { id, delta };
}

export async function updateAnimal(input: {
  animalId: string;
  tag?: string;
  category?: AnimalCategory;
  sex?: AnimalSex;
  birthDate?: string | null;
}): Promise<void> {
  const db = getOfflineDb();
  const current = await db.animals.get(input.animalId);
  if (!current) throw new Error("Animal não encontrado no aparelho.");
  if (!Number.isFinite(current.row_version) || current.row_version < 1) {
    throw new Error("Sincronize o cadastro antes de editar.");
  }

  const payload: Record<string, unknown> = {
    id: input.animalId,
    base_version: current.row_version,
  };
  if (input.tag !== undefined) payload.tag = input.tag.trim();
  if (input.category !== undefined) payload.category = input.category;
  if (input.sex !== undefined) payload.sex = input.sex;
  if (input.birthDate !== undefined) payload.birth_date = input.birthDate;

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "animal_update",
    op: "insert",
    payload,
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.animals, db.outbox, async () => {
    await db.animals.put({
      ...current,
      tag: input.tag !== undefined ? input.tag.trim() : current.tag,
      category: input.category ?? current.category,
      sex: input.sex ?? current.sex,
      birth_date:
        input.birthDate !== undefined
          ? input.birthDate
          : current.birth_date,
    });
    await db.outbox.add(item);
  });

  void syncNow();
}

export async function retryAnimalConflict(seq: number): Promise<void> {
  const db = getOfflineDb();
  const item = await db.outbox.get(seq);
  if (!item || item.entity !== "animal_update") return;

  const serverVersion = Number(item.server_payload?.row_version ?? 0);
  if (!serverVersion) return;

  // Uma nova tentativa é uma mutação nova: id e client_mutation_id novos.
  // Reutilizar a chave anterior faria o servidor devolver o conflito gravado.
  await db.transaction("rw", db.outbox, async () => {
    await db.outbox.delete(seq);
    await db.outbox.add({
      id: uuidv7(),
      entity: "animal_update",
      op: "insert",
      payload: {
        ...item.payload,
        base_version: serverVersion,
        ...(item.conflict_id ? { conflict_id: item.conflict_id } : {}),
      },
      client_mutation_id: uuidv7(),
      status: "pending",
      attempts: 0,
      last_error: null,
      created_at: Date.now(),
    });
  });

  void syncNow();
}

export async function discardConflict(seq: number): Promise<string | null> {
  const db = getOfflineDb();
  const item = await db.outbox.get(seq);
  await db.outbox.delete(seq);
  return item?.entity === "animal_update" ? item.conflict_id ?? null : null;
}

export async function recordHealthEvent(input: {
  farmId: string;
  animalId: string;
  kind: HealthKind;
  product: string;
  dose?: string | null;
  appliedAt?: string;
  withdrawalDays?: number;
  notes?: string | null;
}): Promise<string> {
  const db = getOfflineDb();
  const id = uuidv7();
  const appliedAt = input.appliedAt ?? new Date().toISOString();
  const withdrawalDays = input.withdrawalDays ?? 0;
  const product = input.product.trim();
  const dose = input.dose?.trim() ? input.dose.trim() : null;
  const notes = input.notes?.trim() ? input.notes.trim() : null;

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "health_event",
    op: "insert",
    payload: {
      id,
      farm_id: input.farmId,
      animal_id: input.animalId,
      kind: input.kind,
      product,
      applied_at: appliedAt,
      withdrawal_days: withdrawalDays,
      ...(dose ? { dose } : {}),
      ...(notes ? { notes } : {}),
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.healthEvents, db.outbox, async () => {
    await db.healthEvents.put({
      id,
      farm_id: input.farmId,
      animal_id: input.animalId,
      lot_id: null,
      kind: input.kind,
      product,
      dose,
      applied_at: appliedAt,
      withdrawal_days: withdrawalDays,
      notes,
    });
    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

export async function recordReproduction(input: {
  farmId: string;
  animalId: string;
  kind: ReproKind;
  occurredAt?: string;
  method?: string | null;
  result?: "pregnant" | "open" | null;
  notes?: string | null;
}): Promise<string> {
  const db = getOfflineDb();
  const id = uuidv7();
  const occurredAt = input.occurredAt ?? new Date().toISOString();
  const method = input.method?.trim() ? input.method.trim() : null;
  const result = input.result ?? null;
  const notes = input.notes?.trim() ? input.notes.trim() : null;

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "reproduction_event",
    op: "insert",
    payload: {
      id,
      farm_id: input.farmId,
      animal_id: input.animalId,
      kind: input.kind,
      occurred_at: occurredAt,
      ...(method ? { method } : {}),
      ...(result ? { result } : {}),
      ...(notes ? { notes } : {}),
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.reproductionEvents, db.outbox, async () => {
    await db.reproductionEvents.put({
      id,
      farm_id: input.farmId,
      animal_id: input.animalId,
      kind: input.kind,
      occurred_at: occurredAt,
      method,
      result,
      notes,
    });
    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

export async function recordHarvest(input: {
  farmId: string;
  fieldId: string;
  seasonLabel: string;
  areaHa: number;
  quantity: number;
  unit: HarvestUnit;
  harvestedAt?: string;
  notes?: string | null;
}): Promise<string> {
  const db = getOfflineDb();
  const id = uuidv7();
  const harvestedAt = input.harvestedAt ?? new Date().toISOString();
  const seasonLabel = input.seasonLabel.trim();
  const notes = input.notes?.trim() ? input.notes.trim() : null;

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "harvest",
    op: "insert",
    payload: {
      id,
      farm_id: input.farmId,
      field_id: input.fieldId,
      season_label: seasonLabel,
      harvested_at: harvestedAt,
      area_ha: input.areaHa,
      quantity: input.quantity,
      unit: input.unit,
      ...(notes ? { notes } : {}),
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.harvests, db.outbox, async () => {
    await db.harvests.put({
      id,
      farm_id: input.farmId,
      field_id: input.fieldId,
      season_label: seasonLabel,
      harvested_at: harvestedAt,
      area_ha: String(input.areaHa),
      quantity: String(input.quantity),
      unit: input.unit,
      notes,
    });
    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

export async function recordFinanceAccount(input: {
  name: string;
  kind: "cash" | "bank";
  openingBalanceCents?: number;
}): Promise<string> {
  const db = getOfflineDb();
  const id = uuidv7();
  const name = input.name.trim();
  const opening = input.openingBalanceCents ?? 0;

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "finance_account",
    op: "insert",
    payload: {
      id,
      name,
      kind: input.kind,
      opening_balance_cents: opening,
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.financeAccounts, db.outbox, async () => {
    await db.financeAccounts.put({
      id,
      name,
      kind: input.kind,
      opening_balance_cents: opening,
      is_active: true,
    });
    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

export async function recordCostCenter(input: {
  name: string;
  farmId?: string | null;
  fieldId?: string | null;
  lotId?: string | null;
  seasonLabel?: string | null;
  kind?: "general" | "field" | "lot" | "activity";
}): Promise<string> {
  const db = getOfflineDb();
  const id = uuidv7();
  const name = input.name.trim();
  const kind = input.kind ?? "general";
  const farmId = input.farmId ?? null;
  const fieldId = input.fieldId ?? null;
  const lotId = input.lotId ?? null;
  const seasonLabel = input.seasonLabel?.trim() ? input.seasonLabel.trim() : null;

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "cost_center",
    op: "insert",
    payload: {
      id,
      name,
      farm_id: farmId,
      field_id: fieldId,
      lot_id: lotId,
      season_label: seasonLabel,
      kind,
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.costCenters, db.outbox, async () => {
    await db.costCenters.put({
      id,
      name,
      farm_id: farmId,
      field_id: fieldId,
      lot_id: lotId,
      season_label: seasonLabel,
      kind,
    });
    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

export async function recordFinanceEntry(input: {
  kind: FinanceKind;
  description: string;
  amountCents: number;
  dueDate: string;
  farmId?: string | null;
  costCenterId?: string | null;
  accountId?: string | null;
  category?: string | null;
  notes?: string | null;
}): Promise<string> {
  const db = getOfflineDb();
  const id = uuidv7();
  const description = input.description.trim();
  const farmId = input.farmId ?? null;
  const costCenterId = input.costCenterId ?? null;
  const accountId = input.accountId ?? null;
  const category = input.category?.trim() ? input.category.trim() : null;
  const notes = input.notes?.trim() ? input.notes.trim() : null;

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "finance_entry",
    op: "insert",
    payload: {
      id,
      farm_id: farmId,
      cost_center_id: costCenterId,
      account_id: accountId,
      kind: input.kind,
      description,
      amount_cents: input.amountCents,
      due_date: input.dueDate,
      ...(category ? { category } : {}),
      ...(notes ? { notes } : {}),
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.financeEntries, db.outbox, async () => {
    await db.financeEntries.put({
      id,
      farm_id: farmId,
      cost_center_id: costCenterId,
      account_id: accountId,
      kind: input.kind,
      status: "open",
      description,
      amount_cents: input.amountCents,
      due_date: input.dueDate,
      paid_at: null,
      category,
      notes,
    });
    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

export async function settleFinanceEntry(input: {
  entryId: string;
  accountId?: string | null;
}): Promise<void> {
  const db = getOfflineDb();
  const paidAt = new Date().toISOString();
  const accountId = input.accountId ?? null;

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "finance_settle",
    op: "insert",
    payload: {
      entry_id: input.entryId,
      account_id: accountId,
      paid_at: paidAt,
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.financeEntries, db.outbox, async () => {
    const entry = await db.financeEntries.get(input.entryId);
    if (entry) {
      await db.financeEntries.put({
        ...entry,
        status: "paid",
        paid_at: paidAt,
        account_id: accountId ?? entry.account_id,
      });
    }
    await db.outbox.add(item);
  });

  void syncNow();
}

export async function recordCarcassYield(input: {
  category: AnimalCategory;
  yieldPercent: number;
}): Promise<void> {
  const db = getOfflineDb();
  const existing = await db.carcassYields.get(input.category);
  const id = existing?.id ?? uuidv7();
  const yieldPercent = Math.round(input.yieldPercent * 100) / 100;

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "carcass_yield",
    op: "insert",
    payload: {
      id,
      category: input.category,
      yield_percent: yieldPercent,
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.carcassYields, db.outbox, async () => {
    await db.carcassYields.put({
      id,
      category: input.category,
      yield_percent: yieldPercent,
    });
    await db.outbox.add(item);
  });

  void syncNow();
}

export type BankImportItem = {
  fitid: string;
  postedAt: string;
  amountCents: number;
  memo?: string | null;
};

export async function recordBankTransactions(input: {
  accountId: string;
  transactions: BankImportItem[];
}): Promise<{ imported: number; skipped: number }> {
  const db = getOfflineDb();
  const existing = await db.bankTransactions
    .where("account_id")
    .equals(input.accountId)
    .toArray();
  const seen = new Set(existing.map((transaction) => transaction.fitid));
  let imported = 0;
  let skipped = 0;

  await db.transaction("rw", db.bankTransactions, db.outbox, async () => {
    for (const transaction of input.transactions) {
      if (seen.has(transaction.fitid)) {
        skipped += 1;
        continue;
      }

      const id = uuidv7();
      const memo = transaction.memo?.trim() ? transaction.memo.trim() : null;

      await db.bankTransactions.put({
        id,
        account_id: input.accountId,
        posted_at: transaction.postedAt,
        amount_cents: transaction.amountCents,
        memo,
        fitid: transaction.fitid,
        status: "pending",
        finance_entry_id: null,
      });

      await db.outbox.add({
        id: uuidv7(),
        entity: "bank_transaction",
        op: "insert",
        payload: {
          id,
          account_id: input.accountId,
          posted_at: transaction.postedAt,
          amount_cents: transaction.amountCents,
          fitid: transaction.fitid,
          ...(memo ? { memo } : {}),
        },
        client_mutation_id: uuidv7(),
        status: "pending",
        attempts: 0,
        last_error: null,
        created_at: Date.now(),
      });

      seen.add(transaction.fitid);
      imported += 1;
    }
  });

  if (imported > 0) void syncNow();
  return { imported, skipped };
}

export async function matchBankTransaction(input: {
  transactionId: string;
  entryId: string;
}): Promise<void> {
  const db = getOfflineDb();
  const transaction = await db.bankTransactions.get(input.transactionId);
  if (!transaction) return;

  const paidAt = new Date(`${transaction.posted_at}T12:00:00`).toISOString();

  await db.transaction("rw", db.bankTransactions, db.financeEntries, db.outbox, async () => {
    await db.bankTransactions.put({
      ...transaction,
      status: "matched",
      finance_entry_id: input.entryId,
    });

    const entry = await db.financeEntries.get(input.entryId);
    if (entry) {
      await db.financeEntries.put({
        ...entry,
        status: "paid",
        paid_at: paidAt,
        account_id: transaction.account_id,
      });
    }

    await db.outbox.add({
      id: uuidv7(),
      entity: "bank_match",
      op: "insert",
      payload: {
        transaction_id: input.transactionId,
        entry_id: input.entryId,
      },
      client_mutation_id: uuidv7(),
      status: "pending",
      attempts: 0,
      last_error: null,
      created_at: Date.now(),
    });
  });

  void syncNow();
}

export async function ignoreBankTransaction(
  transactionId: string,
): Promise<void> {
  const db = getOfflineDb();
  const transaction = await db.bankTransactions.get(transactionId);
  if (!transaction) return;

  await db.transaction("rw", db.bankTransactions, db.outbox, async () => {
    await db.bankTransactions.put({ ...transaction, status: "ignored" });
    await db.outbox.add({
      id: uuidv7(),
      entity: "bank_ignore",
      op: "insert",
      payload: { transaction_id: transactionId },
      client_mutation_id: uuidv7(),
      status: "pending",
      attempts: 0,
      last_error: null,
      created_at: Date.now(),
    });
  });

  void syncNow();
}

export async function recordMachine(input: {
  farmId: string;
  name: string;
  kind: MachineKind;
  initialHourMeter?: number;
  hourMeter?: number;
  serviceIntervalHours?: number | null;
  notes?: string | null;
}): Promise<string> {
  const db = getOfflineDb();
  const id = uuidv7();
  const initial = input.initialHourMeter ?? 0;
  const hourMeter = Math.max(initial, input.hourMeter ?? initial);
  const name = input.name.trim();
  const notes = input.notes?.trim() ? input.notes.trim() : null;
  const interval =
    input.serviceIntervalHours && input.serviceIntervalHours > 0
      ? input.serviceIntervalHours
      : null;

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "machine",
    op: "insert",
    payload: {
      id,
      farm_id: input.farmId,
      name,
      kind: input.kind,
      initial_hour_meter: initial,
      hour_meter: hourMeter,
      ...(interval !== null ? { service_interval_hours: interval } : {}),
      ...(notes ? { notes } : {}),
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.machines, db.outbox, async () => {
    await db.machines.put({
      id,
      farm_id: input.farmId,
      name,
      kind: input.kind,
      status: "active",
      initial_hour_meter: String(initial),
      hour_meter: String(hourMeter),
      service_interval_hours: interval === null ? null : String(interval),
      notes,
    });
    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

export async function recordMachineLog(input: {
  farmId: string;
  machineId: string;
  kind: MachineLogKind;
  occurredAt?: string;
  hourMeter: number;
  quantity?: number | null;
  costCents?: number;
  description?: string | null;
  notes?: string | null;
}): Promise<string> {
  const db = getOfflineDb();
  const id = uuidv7();
  const occurredAt = input.occurredAt ?? new Date().toISOString();
  const description = input.description?.trim()
    ? input.description.trim()
    : null;
  const notes = input.notes?.trim() ? input.notes.trim() : null;
  const quantity =
    input.quantity === null || input.quantity === undefined
      ? null
      : input.quantity;
  const costCents = input.costCents ?? 0;

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "machine_log",
    op: "insert",
    payload: {
      id,
      farm_id: input.farmId,
      machine_id: input.machineId,
      kind: input.kind,
      occurred_at: occurredAt,
      hour_meter: input.hourMeter,
      ...(quantity !== null ? { quantity } : {}),
      cost_cents: costCents,
      ...(description ? { description } : {}),
      ...(notes ? { notes } : {}),
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.machines, db.machineLogs, db.outbox, async () => {
    await db.machineLogs.put({
      id,
      farm_id: input.farmId,
      machine_id: input.machineId,
      kind: input.kind,
      occurred_at: occurredAt,
      hour_meter: String(input.hourMeter),
      quantity: quantity === null ? null : String(quantity),
      cost_cents: costCents,
      description,
      notes,
    });

    const machine = await db.machines.get(input.machineId);
    if (machine && input.hourMeter > Number(machine.hour_meter)) {
      await db.machines.put({
        ...machine,
        hour_meter: String(input.hourMeter),
      });
    }

    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

export async function recordHealthSchedule(input: {
  farmId: string;
  lotId?: string | null;
  animalId?: string | null;
  product: string;
  intervalDays: number;
  firstDueAt: string;
  notes?: string | null;
}): Promise<string> {
  const db = getOfflineDb();
  const id = uuidv7();
  const product = input.product.trim();
  const notes = input.notes?.trim() ? input.notes.trim() : null;
  const lotId = input.lotId ?? null;
  const animalId = input.animalId ?? null;

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "health_schedule",
    op: "insert",
    payload: {
      id,
      farm_id: input.farmId,
      lot_id: lotId,
      animal_id: animalId,
      product,
      interval_days: input.intervalDays,
      first_due_at: input.firstDueAt,
      ...(notes ? { notes } : {}),
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.healthSchedules, db.outbox, async () => {
    await db.healthSchedules.put({
      id,
      farm_id: input.farmId,
      lot_id: lotId,
      animal_id: animalId,
      product,
      interval_days: input.intervalDays,
      first_due_at: input.firstDueAt,
      active: true,
      notes,
    });
    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

export async function archiveHealthSchedule(
  scheduleId: string,
): Promise<void> {
  const db = getOfflineDb();
  const schedule = await db.healthSchedules.get(scheduleId);
  if (!schedule) return;

  await db.transaction("rw", db.healthSchedules, db.outbox, async () => {
    await db.healthSchedules.put({ ...schedule, active: false });
    await db.outbox.add({
      id: uuidv7(),
      entity: "health_schedule_archive",
      op: "insert",
      payload: { schedule_id: scheduleId },
      client_mutation_id: uuidv7(),
      status: "pending",
      attempts: 0,
      last_error: null,
      created_at: Date.now(),
    });
  });

  void syncNow();
}

export async function recordReportSchedule(input: {
  reportKey: string;
  frequency: "weekly" | "monthly";
  weekday?: number | null;
  dayOfMonth?: number | null;
  nextRunAt: string;
  notes?: string | null;
}): Promise<string> {
  const db = getOfflineDb();
  const id = uuidv7();
  const notes = input.notes?.trim() ? input.notes.trim() : null;
  const weekday = input.weekday ?? null;
  const dayOfMonth = input.dayOfMonth ?? null;

  const item: OutboxItem = {
    id: uuidv7(),
    entity: "report_schedule",
    op: "insert",
    payload: {
      id,
      report_key: input.reportKey,
      frequency: input.frequency,
      weekday,
      day_of_month: dayOfMonth,
      next_run_at: input.nextRunAt,
      ...(notes ? { notes } : {}),
    },
    client_mutation_id: uuidv7(),
    status: "pending",
    attempts: 0,
    last_error: null,
    created_at: Date.now(),
  };

  await db.transaction("rw", db.reportSchedules, db.outbox, async () => {
    await db.reportSchedules.put({
      id,
      report_key: input.reportKey,
      frequency: input.frequency,
      weekday,
      day_of_month: dayOfMonth,
      next_run_at: input.nextRunAt,
      last_run_at: null,
      active: true,
      notes,
    });
    await db.outbox.add(item);
  });

  void syncNow();
  return id;
}

export async function runReportSchedule(scheduleId: string): Promise<void> {
  const db = getOfflineDb();
  const schedule = await db.reportSchedules.get(scheduleId);
  if (!schedule) return;

  const today = localDateOnly();
  const nextRunAt = advanceReportDate(
    schedule.frequency,
    schedule.weekday,
    schedule.day_of_month,
    today,
  );

  await db.transaction("rw", db.reportSchedules, db.outbox, async () => {
    await db.reportSchedules.put({
      ...schedule,
      last_run_at: today,
      next_run_at: nextRunAt,
    });
    await db.outbox.add({
      id: uuidv7(),
      entity: "report_schedule_run",
      op: "insert",
      payload: { schedule_id: scheduleId },
      client_mutation_id: uuidv7(),
      status: "pending",
      attempts: 0,
      last_error: null,
      created_at: Date.now(),
    });
  });

  void syncNow();
}

export async function archiveReportSchedule(scheduleId: string): Promise<void> {
  const db = getOfflineDb();
  const schedule = await db.reportSchedules.get(scheduleId);
  if (!schedule) return;

  await db.transaction("rw", db.reportSchedules, db.outbox, async () => {
    await db.reportSchedules.put({ ...schedule, active: false });
    await db.outbox.add({
      id: uuidv7(),
      entity: "report_schedule_archive",
      op: "insert",
      payload: { schedule_id: scheduleId },
      client_mutation_id: uuidv7(),
      status: "pending",
      attempts: 0,
      last_error: null,
      created_at: Date.now(),
    });
  });

  void syncNow();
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
      item.entity === "field_note" && typeof item.payload.id === "string"
        ? item.payload.id
        : null;

    if (result.status === "applied" || result.status === "duplicate") {
      await db.outbox.delete(item.seq);
      if (noteId) {
        await db.notes.update(noteId, { sync_state: "synced" });
      }
      continue;
    }

    if (result.status === "conflict") {
      await db.outbox.update(item.seq, {
        status: "conflict",
        server_payload: result.server ?? null,
        conflict_id: result.conflict_id ?? null,
        attempts: item.attempts + 1,
      });

      const server = result.server;
      if (
        item.entity === "animal_update" &&
        server &&
        typeof server.id === "string"
      ) {
        await db.animals.put({
          id: server.id,
          farm_id: asText(server.farm_id),
          lot_id: asNullableText(server.lot_id),
          tag: asText(server.tag),
          sex: asSex(server.sex),
          category: asCategory(server.category),
          birth_date: asNullableText(server.birth_date),
          status: asText(server.status) || "active",
          row_version: Number(server.row_version ?? 1),
        });
      }
      continue;
    }

    await db.outbox.update(item.seq, {
      status: "error",
      attempts: item.attempts + 1,
      last_error:
        result.code === "PLAN_LIMIT"
          ? "Limite do plano atingido. Faça upgrade em Plano e cobrança."
          : result.code ?? "REJECTED",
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

function asSex(value: unknown): AnimalSex {
  return value === "male" ? "male" : "female";
}

function asCategory(value: unknown): AnimalCategory {
  const allowed: AnimalCategory[] = [
    "calf",
    "heifer",
    "steer",
    "bull",
    "cow",
    "ox",
  ];
  return allowed.includes(value as AnimalCategory)
    ? (value as AnimalCategory)
    : "calf";
}

function asHealthKind(value: unknown): HealthKind {
  const allowed: HealthKind[] = [
    "vaccination",
    "deworming",
    "treatment",
    "other",
  ];
  return allowed.includes(value as HealthKind)
    ? (value as HealthKind)
    : "other";
}

function asReproKind(value: unknown): ReproKind {
  const allowed: ReproKind[] = [
    "heat",
    "insemination",
    "pregnancy_check",
    "calving",
    "abortion",
  ];
  return allowed.includes(value as ReproKind)
    ? (value as ReproKind)
    : "heat";
}

async function applyChanges(db: AgroDB, changes: ChangeRow[]): Promise<void> {
  for (const change of changes) {
    if (clearing) return;

    const row = change.row;
    const deleted = change.op === "D" || !row || Boolean(row.deleted_at);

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
            area_ha: asNullableText(row?.area_ha),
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
      case "lot":
        if (deleted) {
          await db.lots.delete(change.id);
        } else {
          await db.lots.put({
            id: change.id,
            farm_id: asText(row?.farm_id),
            name: asText(row?.name),
          });
        }
        break;
      case "animal":
        if (deleted) {
          await db.animals.delete(change.id);
        } else {
          await db.animals.put({
            id: change.id,
            farm_id: asText(row?.farm_id),
            lot_id: asNullableText(row?.lot_id),
            tag: asText(row?.tag),
            sex: asSex(row?.sex),
            category: asCategory(row?.category),
            birth_date: asNullableText(row?.birth_date),
            status: asText(row?.status) || "active",
            row_version: Number(row?.row_version ?? 1),
          });
        }
        break;
      case "weighing":
        if (deleted) {
          await db.weighings.delete(change.id);
        } else {
          await db.weighings.put({
            id: change.id,
            farm_id: asText(row?.farm_id),
            animal_id: asText(row?.animal_id),
            weight_kg: asText(row?.weight_kg),
            measured_at: asText(row?.measured_at),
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
      case "item":
        if (deleted) {
          await db.items.delete(change.id);
        } else {
          await db.items.put({
            id: change.id,
            name: asText(row?.name),
            unit: asText(row?.unit) || "un",
            kind: asText(row?.kind) || "input",
            min_stock: asNullableText(row?.min_stock),
          });
        }
        break;
      case "warehouse":
        if (deleted) {
          await db.warehouses.delete(change.id);
        } else {
          await db.warehouses.put({
            id: change.id,
            farm_id: asText(row?.farm_id),
            name: asText(row?.name),
          });
        }
        break;
      case "stock_movement":
        if (deleted) {
          await db.stockMovements.delete(change.id);
        } else {
          await db.stockMovements.put({
            id: change.id,
            farm_id: asText(row?.farm_id),
            warehouse_id: asText(row?.warehouse_id),
            item_id: asText(row?.item_id),
            kind: asText(row?.kind),
            quantity: asText(row?.quantity),
            occurred_at: asText(row?.occurred_at),
            reason: asNullableText(row?.reason),
            unit_cost_cents:
              row?.unit_cost_cents === null ||
              row?.unit_cost_cents === undefined
                ? null
                : Number(row.unit_cost_cents),
          });
        }
        break;
      case "field_operation":
        if (deleted) {
          await db.operations.delete(change.id);
        } else {
          await db.operations.put({
            id: change.id,
            farm_id: asText(row?.farm_id),
            field_id: asText(row?.field_id),
            kind: asText(row?.kind),
            area_ha: asNullableText(row?.area_ha),
            started_at: asText(row?.started_at) || asText(row?.created_at),
            notes: asNullableText(row?.notes),
          });
        }
        break;
      case "health_event":
        if (deleted) {
          await db.healthEvents.delete(change.id);
        } else {
          await db.healthEvents.put({
            id: change.id,
            farm_id: asText(row?.farm_id),
            animal_id: asNullableText(row?.animal_id),
            lot_id: asNullableText(row?.lot_id),
            kind: asHealthKind(row?.kind),
            product: asText(row?.product),
            dose: asNullableText(row?.dose),
            applied_at: asText(row?.applied_at) || asText(row?.created_at),
            withdrawal_days: Number(row?.withdrawal_days ?? 0),
            notes: asNullableText(row?.notes),
          });
        }
        break;
      case "reproduction_event":
        if (deleted) {
          await db.reproductionEvents.delete(change.id);
        } else {
          await db.reproductionEvents.put({
            id: change.id,
            farm_id: asText(row?.farm_id),
            animal_id: asText(row?.animal_id),
            kind: asReproKind(row?.kind),
            occurred_at:
              asText(row?.occurred_at) || asText(row?.created_at),
            method: asNullableText(row?.method),
            result:
              row?.result === "pregnant" || row?.result === "open"
                ? row.result
                : null,
            notes: asNullableText(row?.notes),
          });
        }
        break;
      case "harvest":
        if (deleted) {
          await db.harvests.delete(change.id);
        } else {
          await db.harvests.put({
            id: change.id,
            farm_id: asText(row?.farm_id),
            field_id: asText(row?.field_id),
            season_label: asText(row?.season_label),
            harvested_at:
              asText(row?.harvested_at) || asText(row?.created_at),
            area_ha: asText(row?.area_ha),
            quantity: asText(row?.quantity),
            unit:
              row?.unit === "kg" || row?.unit === "t" ? row.unit : "sc",
            notes: asNullableText(row?.notes),
          });
        }
        break;
      case "finance_account":
        if (deleted) {
          await db.financeAccounts.delete(change.id);
        } else {
          await db.financeAccounts.put({
            id: change.id,
            name: asText(row?.name),
            kind: row?.kind === "cash" ? "cash" : "bank",
            opening_balance_cents: Number(row?.opening_balance_cents ?? 0),
            is_active: row?.is_active !== false,
          });
        }
        break;
      case "cost_center":
        if (deleted) {
          await db.costCenters.delete(change.id);
        } else {
          await db.costCenters.put({
            id: change.id,
            name: asText(row?.name),
            farm_id: asNullableText(row?.farm_id),
            field_id: asNullableText(row?.field_id),
            lot_id: asNullableText(row?.lot_id),
            season_label: asNullableText(row?.season_label),
            kind: asText(row?.kind) || "general",
          });
        }
        break;
      case "finance_entry":
        if (deleted) {
          await db.financeEntries.delete(change.id);
        } else {
          await db.financeEntries.put({
            id: change.id,
            farm_id: asNullableText(row?.farm_id),
            cost_center_id: asNullableText(row?.cost_center_id),
            account_id: asNullableText(row?.account_id),
            kind: row?.kind === "receivable" ? "receivable" : "payable",
            status:
              row?.status === "paid" || row?.status === "canceled"
                ? row.status
                : "open",
            description: asText(row?.description),
            amount_cents: Number(row?.amount_cents ?? 0),
            due_date: asText(row?.due_date),
            paid_at: asNullableText(row?.paid_at),
            category: asNullableText(row?.category),
            notes: asNullableText(row?.notes),
          });
        }
        break;
      case "carcass_yield": {
        const category = asCategory(row?.category);
        if (deleted) {
          await db.carcassYields.delete(category);
        } else {
          await db.carcassYields.put({
            id: change.id,
            category,
            yield_percent: Number(row?.yield_percent ?? 0),
          });
        }
        break;
      }
      case "bank_transaction":
        if (deleted) {
          await db.bankTransactions.delete(change.id);
        } else {
          await db.bankTransactions.put({
            id: change.id,
            account_id: asText(row?.account_id),
            posted_at: asText(row?.posted_at),
            amount_cents: Number(row?.amount_cents ?? 0),
            memo: asNullableText(row?.memo),
            fitid: asText(row?.fitid),
            status:
              row?.status === "matched" || row?.status === "ignored"
                ? row.status
                : "pending",
            finance_entry_id: asNullableText(row?.finance_entry_id),
          });
        }
        break;
      case "machine":
        if (deleted) {
          await db.machines.delete(change.id);
        } else {
          await db.machines.put({
            id: change.id,
            farm_id: asText(row?.farm_id),
            name: asText(row?.name),
            kind:
              row?.kind === "truck" ||
              row?.kind === "implement" ||
              row?.kind === "other"
                ? row.kind
                : "tractor",
            status: asText(row?.status) || "active",
            initial_hour_meter: asText(row?.initial_hour_meter) || "0",
            hour_meter: asText(row?.hour_meter) || "0",
            service_interval_hours: asNullableText(
              row?.service_interval_hours,
            ),
            notes: asNullableText(row?.notes),
          });
        }
        break;
      case "machine_log":
        if (deleted) {
          await db.machineLogs.delete(change.id);
        } else {
          await db.machineLogs.put({
            id: change.id,
            farm_id: asText(row?.farm_id),
            machine_id: asText(row?.machine_id),
            kind:
              row?.kind === "fuel" ||
              row?.kind === "maintenance" ||
              row?.kind === "other"
                ? row.kind
                : "service",
            occurred_at: asText(row?.occurred_at),
            hour_meter: asText(row?.hour_meter) || "0",
            quantity: asNullableText(row?.quantity),
            cost_cents: Number(row?.cost_cents ?? 0),
            description: asNullableText(row?.description),
            notes: asNullableText(row?.notes),
          });
        }
        break;
      case "health_schedule":
        if (deleted) {
          await db.healthSchedules.delete(change.id);
        } else {
          await db.healthSchedules.put({
            id: change.id,
            farm_id: asText(row?.farm_id),
            lot_id: asNullableText(row?.lot_id),
            animal_id: asNullableText(row?.animal_id),
            product: asText(row?.product),
            interval_days: Number(row?.interval_days ?? 1),
            first_due_at: asText(row?.first_due_at),
            active: row?.active !== false,
            notes: asNullableText(row?.notes),
          });
        }
        break;
      case "report_schedule":
        if (deleted) {
          await db.reportSchedules.delete(change.id);
        } else {
          await db.reportSchedules.put({
            id: change.id,
            report_key: asText(row?.report_key),
            frequency:
              row?.frequency === "monthly" ? "monthly" : "weekly",
            weekday:
              row?.weekday === null || row?.weekday === undefined
                ? null
                : Number(row.weekday),
            day_of_month:
              row?.day_of_month === null || row?.day_of_month === undefined
                ? null
                : Number(row.day_of_month),
            next_run_at: asText(row?.next_run_at),
            last_run_at: asNullableText(row?.last_run_at),
            active: row?.active !== false,
            notes: asNullableText(row?.notes),
          });
        }
        break;
      default:
        break;
    }
  }
}

async function pullChanges(db: AgroDB): Promise<void> {
  let cursor = Number((await db.meta.get("lastSeq"))?.value ?? "0");
  if (!Number.isFinite(cursor) || cursor < 0) cursor = 0;

  for (let page = 0; page < 50; page += 1) {
    if (clearing) return;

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
    if (clearing) return;
    cursor = data.next_seq;
    await db.meta.put({ key: "lastSeq", value: String(cursor) });

    if (!data.has_more) break;
  }
}

async function bootstrapLocalData(): Promise<boolean> {
  const db = getOfflineDb();

  if (clearing) return false;

  const response = await fetch("/api/v1/sync/bootstrap");
  if (!response.ok) return false;

  const payload = (await response.json()) as BootstrapPayload;
  const changes: ChangeRow[] = [];

  const add = (table: string, rows?: Row[]) => {
    for (const row of rows ?? []) {
      if (typeof row.id !== "string") continue;
      changes.push({ seq: 0, table, op: "I", id: row.id, row });
    }
  };

  add("farm", payload.farms);
  add("field", payload.fields);
  add("pasture", payload.pastures);
  add("lot", payload.lots);
  add("animal", payload.animals);
  add("item", payload.items);
  add("warehouse", payload.warehouses);
  add("weighing", payload.weighings);
  add("stock_movement", payload.stock_movements);
  add("field_operation", payload.field_operations);
  add("field_note", payload.field_notes);
  add("health_event", payload.health_events);
  add("reproduction_event", payload.reproduction_events);
  add("harvest", payload.harvests);
  add("finance_account", payload.finance_accounts);
  add("cost_center", payload.cost_centers);
  add("finance_entry", payload.finance_entries);
  add("carcass_yield", payload.carcass_yields);
  add("bank_transaction", payload.bank_transactions);
  add("machine", payload.machines);
  add("machine_log", payload.machine_logs);
  add("health_schedule", payload.health_schedules);
  add("report_schedule", payload.report_schedules);

  await applyChanges(db, changes);

  if (clearing) return false;

  // Se o pacote foi truncado (eventos demais), voltamos o cursor para 0:
  // o pull incremental reaplica tudo de forma idempotente.
  const nextSeq = payload.complete ? Number(payload.last_seq) : 0;
  await db.meta.put({ key: "lastSeq", value: String(nextSeq) });
  await db.meta.put({ key: "bootstrapDone", value: "1" });

  return true;
}

export async function syncNow(): Promise<SyncSnapshot> {
  if (running) {
    queued = true;
    return getSyncSnapshot();
  }
  if (clearing) return getSyncSnapshot();

  if (!isOnline()) {
    const snapshot = await getSyncSnapshot();
    emit({ ...snapshot, online: false });
    return { ...snapshot, online: false };
  }

  running = true;
  const db = getOfflineDb();

  try {
    // Auto-recuperação: cursor avançado com espelho vazio indica limpeza
    // interrompida ou corrida com logout. Força um novo full pull.
    const [farmCount, cursorMeta, bootstrapMeta] = await Promise.all([
      db.farms.count(),
      db.meta.get("lastSeq"),
      db.meta.get("bootstrapDone"),
    ]);
    if (farmCount === 0 && Number(cursorMeta?.value ?? "0") > 0) {
      await db.meta.put({ key: "lastSeq", value: "0" });
    }

    if (
      farmCount === 0 &&
      bootstrapMeta?.value !== "1" &&
      !bootstrapping
    ) {
      bootstrapping = true;
      try {
        await bootstrapLocalData();
      } catch {
        // Sem bootstrap, o pull incremental ainda preenche o espelho.
      } finally {
        bootstrapping = false;
      }
    }

    await flushPush(db);
    if (clearing) return getSyncSnapshot();

    await pullChanges(db);
    if (clearing) return getSyncSnapshot();

    await db.meta.put({
      key: "lastSyncAt",
      value: new Date().toISOString(),
    });
    await db.meta.put({ key: "lastError", value: "" });
  } catch (error) {
    if (!clearing) {
      if (process.env.NODE_ENV !== "production") {
        console.error("[sync] falha", error);
      }
      await db.meta.put({
        key: "lastError",
        value: "Não foi possível sincronizar agora.",
      });
    }
  } finally {
    running = false;
  }

  const snapshot = await getSyncSnapshot();
  emit(snapshot);

  if (queued) {
    queued = false;
    return syncNow();
  }

  return snapshot;
}

function clearLocalCaches() {
  if (typeof window === "undefined") return;
  try {
    const storage = window.localStorage;
    for (let index = storage.length - 1; index >= 0; index -= 1) {
      const key = storage.key(index);
      if (key?.startsWith("agro:weather:")) {
        storage.removeItem(key);
      }
    }
  } catch {
    // Armazenamento indisponível (modo privado/política); não há o que limpar.
  }
}

export async function ensureOfflineScope(
  userId: string,
  orgId: string | null,
): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const db = getOfflineDb();
  const target = `${userId}:${orgId ?? ""}`;
  const stored = await db.meta.get("offlineScope");
  const current = stored?.value ?? null;
  if (current === target) return false;

  const hasData =
    (await db.farms.count()) > 0 ||
    (await db.animals.count()) > 0 ||
    (await db.notes.count()) > 0 ||
    (await db.outbox.count()) > 0;

  // Cache antigo (sem chave) ou de outro usuário/organização: descarta para
  // não misturar tenants nem filas no mesmo navegador.
  if (current !== null || hasData) {
    await clearOfflineData();
  }
  await db.meta.put({ key: "offlineScope", value: target });
  return true;
}

export async function clearOfflineData(): Promise<void> {
  if (typeof window === "undefined") return;
  const db = getOfflineDb();

  clearing = true;
  try {
    await Promise.all([
      db.farms.clear(),
      db.fields.clear(),
      db.pastures.clear(),
      db.lots.clear(),
      db.animals.clear(),
      db.weighings.clear(),
      db.items.clear(),
      db.warehouses.clear(),
      db.stockMovements.clear(),
      db.operations.clear(),
      db.healthEvents.clear(),
      db.reproductionEvents.clear(),
      db.harvests.clear(),
      db.financeAccounts.clear(),
      db.costCenters.clear(),
      db.financeEntries.clear(),
      db.carcassYields.clear(),
      db.bankTransactions.clear(),
      db.machines.clear(),
      db.machineLogs.clear(),
      db.healthSchedules.clear(),
      db.reportSchedules.clear(),
      db.notes.clear(),
      db.outbox.clear(),
      db.meta.clear(),
    ]);
    clearLocalCaches();
  } finally {
    clearing = false;
  }
}

export async function resetLocalData(): Promise<SyncSnapshot> {
  const db = getOfflineDb();
  await Promise.all([
    db.farms.clear(),
    db.fields.clear(),
    db.pastures.clear(),
    db.lots.clear(),
    db.animals.clear(),
    db.weighings.clear(),
    db.items.clear(),
    db.warehouses.clear(),
    db.stockMovements.clear(),
    db.operations.clear(),
    db.healthEvents.clear(),
    db.reproductionEvents.clear(),
    db.harvests.clear(),
    db.financeAccounts.clear(),
    db.costCenters.clear(),
    db.financeEntries.clear(),
    db.carcassYields.clear(),
    db.bankTransactions.clear(),
    db.machines.clear(),
    db.machineLogs.clear(),
    db.healthSchedules.clear(),
    db.reportSchedules.clear(),
    db.notes.clear(),
  ]);
  clearLocalCaches();
  await db.meta.put({ key: "lastSeq", value: "0" });
  return syncNow();
}
