import "server-only";
import { and, asc, eq, gt, isNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { asUser, type Db } from "@/db/pg";
import {
  animal,
  changeLog,
  field,
  fieldNote,
  fieldOperation,
  item,
  lot,
  lotMembership,
  stockMovement,
  warehouse,
  weighing,
} from "@/db/schema";

export const MAX_PUSH_BATCH = 50;
export const MAX_PULL_LIMIT = 500;

const weighingPayloadSchema = z.object({
  id: z.string().uuid(),
  farm_id: z.string().uuid(),
  animal_id: z.string().uuid(),
  lot_id: z.string().uuid().nullish(),
  weight_kg: z.coerce.number().positive().max(3000),
  measured_at: z.coerce.date(),
  method: z.enum(["scale", "tape", "estimate"]).optional(),
  note: z.string().max(500).nullish(),
  corrects_id: z.string().uuid().nullish(),
});

const fieldNotePayloadSchema = z.object({
  id: z.string().uuid(),
  farm_id: z.string().uuid(),
  field_id: z.string().uuid().nullish(),
  pasture_id: z.string().uuid().nullish(),
  lot_id: z.string().uuid().nullish(),
  body: z.string().trim().min(1).max(4000),
  observed_at: z.coerce.date(),
  latitude: z.coerce.number().min(-90).max(90).nullish(),
  longitude: z.coerce.number().min(-180).max(180).nullish(),
  weather: z.record(z.string(), z.unknown()).nullish(),
});

const animalPayloadSchema = z.object({
  id: z.string().uuid(),
  farm_id: z.string().uuid(),
  lot_id: z.string().uuid().nullish(),
  tag: z.string().trim().min(1).max(40),
  sex: z.enum(["male", "female"]),
  category: z.enum(["calf", "heifer", "steer", "bull", "cow", "ox"]),
  birth_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
    .nullish(),
});

const lotPayloadSchema = z.object({
  id: z.string().uuid(),
  farm_id: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
});

const animalMovePayloadSchema = z.object({
  id: z.string().uuid(),
  farm_id: z.string().uuid(),
  animal_id: z.string().uuid(),
  lot_id: z.string().uuid(),
  moved_at: z.coerce.date().optional(),
});

const itemPayloadSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  unit: z.string().trim().min(1).max(20),
  kind: z
    .enum(["input", "fuel", "feed", "part", "other"])
    .optional(),
  min_stock: z.coerce.number().min(0).nullish(),
});

const warehousePayloadSchema = z.object({
  id: z.string().uuid(),
  farm_id: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
});

const stockMovementPayloadSchema = z.object({
  id: z.string().uuid(),
  farm_id: z.string().uuid(),
  warehouse_id: z.string().uuid(),
  item_id: z.string().uuid(),
  kind: z.enum(["in", "out"]).default("out"),
  quantity: z.coerce.number().positive().max(1_000_000),
  occurred_at: z.coerce.date().optional(),
  reason: z.string().max(200).nullish(),
});

const fieldPayloadSchema = z.object({
  id: z.string().uuid(),
  farm_id: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  area_ha: z.coerce.number().positive().max(1_000_000),
  notes: z.string().max(2000).nullish(),
});

const fieldOperationPayloadSchema = z.object({
  id: z.string().uuid(),
  farm_id: z.string().uuid(),
  field_id: z.string().uuid(),
  kind: z.enum([
    "soil_prep",
    "planting",
    "spraying",
    "fertilizing",
    "harvest",
    "other",
  ]),
  started_at: z.coerce.date().optional(),
  area_ha: z.coerce.number().positive().max(1_000_000).optional(),
  equipment: z.string().max(120).nullish(),
  notes: z.string().max(2000).nullish(),
});

export const mutationSchema = z.object({
  client_mutation_id: z.string().uuid(),
  entity: z.enum([
    "weighing",
    "field_note",
    "animal",
    "lot",
    "animal_move",
    "item",
    "warehouse",
    "stock_movement",
    "field",
    "field_operation",
  ]),
  op: z.literal("insert"),
  payload: z.unknown(),
});

export const pushSchema = z.object({
  org_id: z.string().uuid().optional(),
  device_id: z.string().uuid().nullish(),
  mutations: z.array(mutationSchema).min(1).max(MAX_PUSH_BATCH),
});

export type SyncMutation = z.infer<typeof mutationSchema>;

const BOOTSTRAP_EVENT_LIMIT = 2000;

type Row = Record<string, unknown>;

async function rowsOf(db: Db, query: SQL): Promise<Row[]> {
  const result = (await db.execute(query)) as unknown as {
    rows?: Row[];
  };
  return result.rows ?? [];
}

export type BootstrapPackage = {
  last_seq: number;
  complete: boolean;
  farms: Row[];
  fields: Row[];
  pastures: Row[];
  lots: Row[];
  animals: Row[];
  items: Row[];
  warehouses: Row[];
  weighings: Row[];
  stock_movements: Row[];
  field_operations: Row[];
  field_notes: Row[];
};

/**
 * Pacote inicial de sincronização: cadastros completos + eventos recentes.
 *
 * A ordem importa: `last_seq` é lido ANTES dos dados. Assim, qualquer mudança
 * que aconteça durante a leitura será reaplicada pelo pull incremental
 * (idempotente), e nada é perdido.
 */
export async function bootstrapPackage(
  userId: string,
  orgId: string,
): Promise<BootstrapPackage> {
  return asUser(userId, async (db) => {
    const seqRows = await rowsOf(
      db,
      sql`select coalesce(max(seq), 0)::bigint as last_seq
          from change_log
          where org_id = ${orgId}`,
    );
    const lastSeq = Number(seqRows[0]?.last_seq ?? 0);

    const [
      farms,
      fields,
      pastures,
      lots,
      animals,
      items,
      warehouses,
    ] = await Promise.all([
      rowsOf(
        db,
        sql`select * from farm
            where org_id = ${orgId} and deleted_at is null
            order by name`,
      ),
      rowsOf(
        db,
        sql`select * from field
            where org_id = ${orgId} and deleted_at is null
            order by name`,
      ),
      rowsOf(
        db,
        sql`select * from pasture
            where org_id = ${orgId} and deleted_at is null
            order by name`,
      ),
      rowsOf(
        db,
        sql`select * from lot
            where org_id = ${orgId} and deleted_at is null
            order by name`,
      ),
      rowsOf(
        db,
        sql`select * from animal
            where org_id = ${orgId} and deleted_at is null
            order by tag nulls last`,
      ),
      rowsOf(
        db,
        sql`select * from item
            where org_id = ${orgId} and deleted_at is null
            order by name`,
      ),
      rowsOf(
        db,
        sql`select * from warehouse
            where org_id = ${orgId} and deleted_at is null
            order by name`,
      ),
    ]);

    const [weighings, stockMovements, fieldOperations, fieldNotes] =
      await Promise.all([
        rowsOf(
          db,
          sql`select * from weighing
              where org_id = ${orgId}
              order by measured_at desc
              limit ${BOOTSTRAP_EVENT_LIMIT + 1}`,
        ),
        rowsOf(
          db,
          sql`select * from stock_movement
              where org_id = ${orgId}
              order by occurred_at desc
              limit ${BOOTSTRAP_EVENT_LIMIT + 1}`,
        ),
        rowsOf(
          db,
          sql`select * from field_operation
              where org_id = ${orgId} and deleted_at is null
              order by coalesce(started_at, created_at) desc
              limit ${BOOTSTRAP_EVENT_LIMIT + 1}`,
        ),
        rowsOf(
          db,
          sql`select * from field_note
              where org_id = ${orgId} and deleted_at is null
              order by observed_at desc
              limit ${BOOTSTRAP_EVENT_LIMIT + 1}`,
        ),
      ]);

    const complete =
      weighings.length <= BOOTSTRAP_EVENT_LIMIT &&
      stockMovements.length <= BOOTSTRAP_EVENT_LIMIT &&
      fieldOperations.length <= BOOTSTRAP_EVENT_LIMIT &&
      fieldNotes.length <= BOOTSTRAP_EVENT_LIMIT;

    if (weighings.length > BOOTSTRAP_EVENT_LIMIT) {
      weighings.length = BOOTSTRAP_EVENT_LIMIT;
    }
    if (stockMovements.length > BOOTSTRAP_EVENT_LIMIT) {
      stockMovements.length = BOOTSTRAP_EVENT_LIMIT;
    }
    if (fieldOperations.length > BOOTSTRAP_EVENT_LIMIT) {
      fieldOperations.length = BOOTSTRAP_EVENT_LIMIT;
    }
    if (fieldNotes.length > BOOTSTRAP_EVENT_LIMIT) {
      fieldNotes.length = BOOTSTRAP_EVENT_LIMIT;
    }

    return {
      last_seq: lastSeq,
      complete,
      farms,
      fields,
      pastures,
      lots,
      animals,
      items,
      warehouses,
      weighings,
      stock_movements: stockMovements,
      field_operations: fieldOperations,
      field_notes: fieldNotes,
    };
  });
}

export type PushItemResult = {
  client_mutation_id: string;
  status: "applied" | "duplicate" | "rejected";
  id?: string;
  code?: string;
};

export type PullChange = {
  seq: number;
  table: string;
  op: string;
  id: string;
  row: unknown;
  changed_at: Date;
};

function applied(id: string): PushItemResult {
  return { client_mutation_id: "", status: "applied", id };
}

function rejected(
  clientMutationId: string,
  code: string,
): PushItemResult {
  return { client_mutation_id: clientMutationId, status: "rejected", code };
}

function describeError(error: unknown): { code: string; message: string } {
  let current: unknown = error;
  const messages: string[] = [];

  for (let depth = 0; depth < 6 && current != null; depth += 1) {
    if (typeof current !== "object") break;
    const record = current as {
      code?: unknown;
      message?: unknown;
      cause?: unknown;
    };
    if (typeof record.code === "string" && /^[0-9A-Z]{5}$/.test(record.code)) {
      return { code: record.code, message: messages.join(" | ") };
    }
    if (typeof record.message === "string") messages.push(record.message);
    current = record.cause;
  }

  return { code: "", message: messages.join(" | ") };
}

function errorCode(error: unknown): string {
  const { code, message } = describeError(error);

  if (code === "42501") return "FORBIDDEN";
  if (code === "23503") return "INVALID_REFERENCE";
  if (code === "23505") return "ALREADY_EXISTS";
  if (code === "23514" || code === "23502") return "RULE_VIOLATION";

  if (message.includes("row-level security")) return "FORBIDDEN";
  if (message.includes("foreign key")) return "INVALID_REFERENCE";
  if (message.includes("duplicate key")) return "ALREADY_EXISTS";
  if (message.includes("check constraint")) return "RULE_VIOLATION";
  return "INTERNAL";
}

async function insertWeighing(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
  deviceId: string | null,
): Promise<PushItemResult> {
  const parsed = weighingPayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const inserted = await asUser(userId, (db) =>
    db
      .insert(weighing)
      .values({
        id: payload.id,
        orgId,
        farmId: payload.farm_id,
        animalId: payload.animal_id,
        lotId: payload.lot_id ?? null,
        weightKg: String(payload.weight_kg),
        measuredAt: payload.measured_at,
        method: payload.method ?? "scale",
        correctsId: payload.corrects_id ?? null,
        note: payload.note ?? null,
        deviceId,
        clientMutationId: mutation.client_mutation_id,
      })
      .onConflictDoNothing({ target: [weighing.orgId, weighing.clientMutationId] })
      .returning({ id: weighing.id }),
  );

  if (inserted.length === 0) {
    return {
      client_mutation_id: mutation.client_mutation_id,
      status: "duplicate",
      id: payload.id,
    };
  }

  return {
    ...applied(payload.id),
    client_mutation_id: mutation.client_mutation_id,
  };
}

async function insertFieldNote(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
  deviceId: string | null,
): Promise<PushItemResult> {
  const parsed = fieldNotePayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const inserted = await asUser(userId, (db) =>
    db
      .insert(fieldNote)
      .values({
        id: payload.id,
        orgId,
        farmId: payload.farm_id,
        fieldId: payload.field_id ?? null,
        pastureId: payload.pasture_id ?? null,
        lotId: payload.lot_id ?? null,
        body: payload.body,
        observedAt: payload.observed_at,
        latitude:
          payload.latitude === null || payload.latitude === undefined
            ? null
            : String(payload.latitude),
        longitude:
          payload.longitude === null || payload.longitude === undefined
            ? null
            : String(payload.longitude),
        weather: payload.weather ?? null,
        deviceId,
        clientMutationId: mutation.client_mutation_id,
      })
      .onConflictDoNothing({ target: [fieldNote.orgId, fieldNote.clientMutationId] })
      .returning({ id: fieldNote.id }),
  );

  if (inserted.length === 0) {
    return {
      client_mutation_id: mutation.client_mutation_id,
      status: "duplicate",
      id: payload.id,
    };
  }

  return {
    ...applied(payload.id),
    client_mutation_id: mutation.client_mutation_id,
  };
}

async function insertAnimal(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
): Promise<PushItemResult> {
  const parsed = animalPayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const inserted = await asUser(userId, (db) =>
    db
      .insert(animal)
      .values({
        id: payload.id,
        orgId,
        farmId: payload.farm_id,
        lotId: payload.lot_id ?? null,
        tag: payload.tag,
        sex: payload.sex,
        category: payload.category,
        birthDate: payload.birth_date ?? null,
      })
      .onConflictDoNothing({ target: animal.id })
      .returning({ id: animal.id }),
  );

  if (inserted.length === 0) {
    return {
      client_mutation_id: mutation.client_mutation_id,
      status: "duplicate",
      id: payload.id,
    };
  }

  return {
    ...applied(payload.id),
    client_mutation_id: mutation.client_mutation_id,
  };
}

async function insertLot(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
): Promise<PushItemResult> {
  const parsed = lotPayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const inserted = await asUser(userId, (db) =>
    db
      .insert(lot)
      .values({
        id: payload.id,
        orgId,
        farmId: payload.farm_id,
        name: payload.name,
      })
      .onConflictDoNothing({ target: lot.id })
      .returning({ id: lot.id }),
  );

  if (inserted.length === 0) {
    return {
      client_mutation_id: mutation.client_mutation_id,
      status: "duplicate",
      id: payload.id,
    };
  }

  return {
    ...applied(payload.id),
    client_mutation_id: mutation.client_mutation_id,
  };
}

async function moveAnimal(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
): Promise<PushItemResult> {
  const parsed = animalMovePayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;
  const movedAt = payload.moved_at ?? new Date();

  const outcome = await asUser(userId, async (db) => {
    const [animalRow] = await db
      .select({ id: animal.id, farmId: animal.farmId })
      .from(animal)
      .where(and(eq(animal.id, payload.animal_id), eq(animal.orgId, orgId)))
      .limit(1);

    if (!animalRow || animalRow.farmId !== payload.farm_id) {
      return "invalid" as const;
    }

    const [lotRow] = await db
      .select({ id: lot.id, farmId: lot.farmId })
      .from(lot)
      .where(and(eq(lot.id, payload.lot_id), eq(lot.orgId, orgId)))
      .limit(1);

    if (!lotRow || lotRow.farmId !== animalRow.farmId) {
      return "invalid" as const;
    }

    const [existing] = await db
      .select({ id: lotMembership.id })
      .from(lotMembership)
      .where(eq(lotMembership.id, payload.id))
      .limit(1);

    if (existing) return "duplicate" as const;

    await db
      .update(lotMembership)
      .set({ endedAt: movedAt })
      .where(
        and(
          eq(lotMembership.animalId, payload.animal_id),
          isNull(lotMembership.endedAt),
        ),
      );

    await db.insert(lotMembership).values({
      id: payload.id,
      orgId,
      farmId: animalRow.farmId,
      animalId: payload.animal_id,
      lotId: payload.lot_id,
      startedAt: movedAt,
    });

    await db
      .update(animal)
      .set({ lotId: payload.lot_id })
      .where(eq(animal.id, payload.animal_id));

    return "applied" as const;
  });

  if (outcome === "duplicate") {
    return {
      client_mutation_id: mutation.client_mutation_id,
      status: "duplicate",
      id: payload.id,
    };
  }

  if (outcome === "invalid") {
    return rejected(mutation.client_mutation_id, "INVALID_REFERENCE");
  }

  return {
    ...applied(payload.id),
    client_mutation_id: mutation.client_mutation_id,
  };
}

async function insertItem(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
): Promise<PushItemResult> {
  const parsed = itemPayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const inserted = await asUser(userId, (db) =>
    db
      .insert(item)
      .values({
        id: payload.id,
        orgId,
        name: payload.name,
        unit: payload.unit,
        kind: payload.kind ?? "input",
        minStock:
          payload.min_stock === null || payload.min_stock === undefined
            ? null
            : String(payload.min_stock),
      })
      .onConflictDoNothing({ target: item.id })
      .returning({ id: item.id }),
  );

  if (inserted.length === 0) {
    return {
      client_mutation_id: mutation.client_mutation_id,
      status: "duplicate",
      id: payload.id,
    };
  }

  return {
    ...applied(payload.id),
    client_mutation_id: mutation.client_mutation_id,
  };
}

async function insertWarehouse(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
): Promise<PushItemResult> {
  const parsed = warehousePayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const inserted = await asUser(userId, (db) =>
    db
      .insert(warehouse)
      .values({
        id: payload.id,
        orgId,
        farmId: payload.farm_id,
        name: payload.name,
      })
      .onConflictDoNothing({ target: warehouse.id })
      .returning({ id: warehouse.id }),
  );

  if (inserted.length === 0) {
    return {
      client_mutation_id: mutation.client_mutation_id,
      status: "duplicate",
      id: payload.id,
    };
  }

  return {
    ...applied(payload.id),
    client_mutation_id: mutation.client_mutation_id,
  };
}

async function insertStockMovement(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
): Promise<PushItemResult> {
  const parsed = stockMovementPayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;
  const occurredAt = payload.occurred_at ?? new Date();

  const inserted = await asUser(userId, (db) =>
    db
      .insert(stockMovement)
      .values({
        id: payload.id,
        orgId,
        farmId: payload.farm_id,
        warehouseId: payload.warehouse_id,
        itemId: payload.item_id,
        kind: payload.kind,
        quantity: String(payload.quantity),
        occurredAt,
        reason: payload.reason ?? null,
        clientMutationId: mutation.client_mutation_id,
      })
      .onConflictDoNothing({
        target: [stockMovement.orgId, stockMovement.clientMutationId],
      })
      .returning({ id: stockMovement.id }),
  );

  if (inserted.length === 0) {
    return {
      client_mutation_id: mutation.client_mutation_id,
      status: "duplicate",
      id: payload.id,
    };
  }

  return {
    ...applied(payload.id),
    client_mutation_id: mutation.client_mutation_id,
  };
}

async function insertField(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
): Promise<PushItemResult> {
  const parsed = fieldPayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const inserted = await asUser(userId, (db) =>
    db
      .insert(field)
      .values({
        id: payload.id,
        orgId,
        farmId: payload.farm_id,
        name: payload.name,
        areaHa: String(payload.area_ha),
        notes: payload.notes ?? null,
      })
      .onConflictDoNothing({ target: field.id })
      .returning({ id: field.id }),
  );

  if (inserted.length === 0) {
    return {
      client_mutation_id: mutation.client_mutation_id,
      status: "duplicate",
      id: payload.id,
    };
  }

  return {
    ...applied(payload.id),
    client_mutation_id: mutation.client_mutation_id,
  };
}

async function insertFieldOperation(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
  deviceId: string | null,
): Promise<PushItemResult> {
  const parsed = fieldOperationPayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;
  const startedAt = payload.started_at ?? new Date();

  const inserted = await asUser(userId, (db) =>
    db
      .insert(fieldOperation)
      .values({
        id: payload.id,
        orgId,
        farmId: payload.farm_id,
        fieldId: payload.field_id,
        kind: payload.kind,
        status: "done",
        startedAt,
        areaHa:
          payload.area_ha === undefined ? null : String(payload.area_ha),
        equipment: payload.equipment ?? null,
        notes: payload.notes ?? null,
        deviceId,
        clientMutationId: mutation.client_mutation_id,
      })
      .onConflictDoNothing({
        target: [fieldOperation.orgId, fieldOperation.clientMutationId],
      })
      .returning({ id: fieldOperation.id }),
  );

  if (inserted.length === 0) {
    return {
      client_mutation_id: mutation.client_mutation_id,
      status: "duplicate",
      id: payload.id,
    };
  }

  return {
    ...applied(payload.id),
    client_mutation_id: mutation.client_mutation_id,
  };
}

export async function pushMutations(
  userId: string,
  orgId: string,
  mutations: SyncMutation[],
  deviceId: string | null = null,
): Promise<PushItemResult[]> {
  const results: PushItemResult[] = [];

  for (const mutation of mutations) {
    try {
      const result =
        mutation.entity === "weighing"
          ? await insertWeighing(userId, orgId, mutation, deviceId)
          : mutation.entity === "animal"
            ? await insertAnimal(userId, orgId, mutation)
            : mutation.entity === "lot"
              ? await insertLot(userId, orgId, mutation)
              : mutation.entity === "animal_move"
                ? await moveAnimal(userId, orgId, mutation)
                : mutation.entity === "item"
                  ? await insertItem(userId, orgId, mutation)
                  : mutation.entity === "warehouse"
                    ? await insertWarehouse(userId, orgId, mutation)
                    : mutation.entity === "stock_movement"
                      ? await insertStockMovement(userId, orgId, mutation)
                      : mutation.entity === "field"
                        ? await insertField(userId, orgId, mutation)
                        : mutation.entity === "field_operation"
                          ? await insertFieldOperation(
                              userId,
                              orgId,
                              mutation,
                              deviceId,
                            )
                          : await insertFieldNote(
                              userId,
                              orgId,
                              mutation,
                              deviceId,
                            );
      results.push(result);
    } catch (error) {
      results.push(
        rejected(
          mutation.client_mutation_id,
          errorCode(error),
        ),
      );
    }
  }

  return results;
}

export async function pullChanges(
  userId: string,
  orgId: string,
  since: number,
  farmId: string | null,
  limit = MAX_PULL_LIMIT,
): Promise<{ changes: PullChange[]; next_seq: number; has_more: boolean }> {
  const rows = await asUser(userId, (db) =>
    db
      .select()
      .from(changeLog)
      .where(
        and(
          eq(changeLog.orgId, orgId),
          gt(changeLog.seq, since),
          farmId ? eq(changeLog.farmId, farmId) : undefined,
        ),
      )
      .orderBy(asc(changeLog.seq))
      .limit(limit + 1),
  );

  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);

  return {
    changes: page.map((row) => ({
      seq: Number(row.seq),
      table: row.tableName,
      op: row.op,
      id: row.rowId,
      row: row.rowData,
      changed_at: row.changedAt,
    })),
    next_seq: Number(page[page.length - 1]?.seq ?? since),
    has_more: hasMore,
  };
}
