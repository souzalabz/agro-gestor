import "server-only";
import { createHash, randomUUID } from "node:crypto";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  isNull,
  sql,
  type SQL,
} from "drizzle-orm";
import { z } from "zod";
import { asUser, getDb, type Db } from "@/db/pg";
import { ServiceError } from "@/lib/form";
import { canResolveConflicts } from "@/lib/rbac";
import { advanceReportDate, localDateOnly } from "@/lib/report-schedule";
import { animalLimitReached } from "@/server/services/plan-limits";
import {
  animal,
  bankTransaction,
  carcassYield,
  changeLog,
  costCenter,
  field,
  fieldNote,
  fieldOperation,
  financeAccount,
  financeEntry,
  harvest,
  healthEvent,
  healthSchedule,
  item,
  lot,
  lotMembership,
  machine,
  machineLog,
  membership,
  reproductionEvent,
  reportSchedule,
  stockMovement,
  syncConflict,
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

const animalUpdatePayloadSchema = z.object({
  id: z.string().uuid(),
  base_version: z.coerce.number().int().min(1),
  conflict_id: z.string().uuid().optional(),
  tag: z.string().trim().min(1).max(40).optional(),
  sex: z.enum(["male", "female"]).optional(),
  category: z.enum(["calf", "heifer", "steer", "bull", "cow", "ox"]).optional(),
  birth_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida.")
    .nullish(),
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
  unit_cost_cents: z.coerce.number().int().min(0).nullish(),
  occurred_at: z.coerce.date().optional(),
  reason: z.string().max(200).nullish(),
});

const stockTransferPayloadSchema = z.object({
  id: z.string().uuid(),
  farm_id: z.string().uuid(),
  from_warehouse_id: z.string().uuid(),
  to_warehouse_id: z.string().uuid(),
  item_id: z.string().uuid(),
  quantity: z.coerce.number().positive().max(1_000_000),
  occurred_at: z.coerce.date().optional(),
  out_id: z.string().uuid(),
  in_id: z.string().uuid(),
});

const stockCountPayloadSchema = z.object({
  id: z.string().uuid(),
  farm_id: z.string().uuid(),
  warehouse_id: z.string().uuid(),
  item_id: z.string().uuid(),
  counted_quantity: z.coerce.number().min(0).max(1_000_000_000),
  occurred_at: z.coerce.date().optional(),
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

const healthEventPayloadSchema = z.object({
  id: z.string().uuid(),
  farm_id: z.string().uuid(),
  animal_id: z.string().uuid().nullish(),
  lot_id: z.string().uuid().nullish(),
  kind: z.enum(["vaccination", "deworming", "treatment", "other"]),
  product: z.string().trim().min(1).max(160),
  dose: z.string().max(60).nullish(),
  applied_at: z.coerce.date().optional(),
  withdrawal_days: z.coerce.number().int().min(0).max(365).default(0),
  notes: z.string().max(1000).nullish(),
});

const reproductionPayloadSchema = z.object({
  id: z.string().uuid(),
  farm_id: z.string().uuid(),
  animal_id: z.string().uuid(),
  kind: z.enum([
    "heat",
    "insemination",
    "pregnancy_check",
    "calving",
    "abortion",
  ]),
  occurred_at: z.coerce.date().optional(),
  method: z.string().max(40).nullish(),
  result: z.enum(["pregnant", "open"]).nullish(),
  notes: z.string().max(1000).nullish(),
});

const harvestPayloadSchema = z.object({
  id: z.string().uuid(),
  farm_id: z.string().uuid(),
  field_id: z.string().uuid(),
  season_label: z.string().trim().min(1).max(120),
  harvested_at: z.coerce.date().optional(),
  area_ha: z.coerce.number().positive().max(1_000_000),
  quantity: z.coerce.number().positive().max(1_000_000_000),
  unit: z.enum(["sc", "kg", "t"]).default("sc"),
  notes: z.string().max(1000).nullish(),
});

const financeAccountPayloadSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  kind: z.enum(["cash", "bank"]).default("bank"),
  opening_balance_cents: z.coerce.number().int().min(0).optional(),
});

const costCenterPayloadSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  farm_id: z.string().uuid().nullish(),
  field_id: z.string().uuid().nullish(),
  lot_id: z.string().uuid().nullish(),
  season_label: z.string().trim().max(120).nullish(),
  kind: z.enum(["general", "field", "lot", "activity"]).default("general"),
});

const financeEntryPayloadSchema = z.object({
  id: z.string().uuid(),
  farm_id: z.string().uuid().nullish(),
  cost_center_id: z.string().uuid().nullish(),
  account_id: z.string().uuid().nullish(),
  kind: z.enum(["payable", "receivable"]),
  description: z.string().trim().min(1).max(300),
  amount_cents: z.coerce.number().int().positive().max(1_000_000_000_000),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  category: z.string().max(60).nullish(),
  notes: z.string().max(1000).nullish(),
});

const financeSettlePayloadSchema = z.object({
  entry_id: z.string().uuid(),
  account_id: z.string().uuid().nullish(),
  paid_at: z.coerce.date().optional(),
});

const carcassYieldPayloadSchema = z.object({
  id: z.string().uuid(),
  category: z.enum(["calf", "heifer", "steer", "bull", "cow", "ox"]),
  yield_percent: z.coerce.number().positive().max(100),
});

const bankTransactionPayloadSchema = z.object({
  id: z.string().uuid(),
  account_id: z.string().uuid(),
  posted_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  amount_cents: z.coerce
    .number()
    .int()
    .refine((value) => value !== 0, "Valor não pode ser zero."),
  memo: z.string().max(300).nullish(),
  fitid: z.string().trim().min(1).max(200),
});

const bankMatchPayloadSchema = z.object({
  transaction_id: z.string().uuid(),
  entry_id: z.string().uuid(),
});

const bankIgnorePayloadSchema = z.object({
  transaction_id: z.string().uuid(),
});

const machinePayloadSchema = z.object({
  id: z.string().uuid(),
  farm_id: z.string().uuid(),
  name: z.string().trim().min(1).max(120),
  kind: z.enum(["tractor", "truck", "implement", "other"]).default("tractor"),
  initial_hour_meter: z.coerce.number().min(0).max(1_000_000).optional(),
  hour_meter: z.coerce.number().min(0).max(1_000_000).optional(),
  service_interval_hours: z.coerce
    .number()
    .positive()
    .max(100_000)
    .nullish(),
  notes: z.string().max(1000).nullish(),
});

const machineLogPayloadSchema = z.object({
  id: z.string().uuid(),
  farm_id: z.string().uuid(),
  machine_id: z.string().uuid(),
  kind: z.enum(["fuel", "maintenance", "service", "other"]).default("service"),
  occurred_at: z.coerce.date().optional(),
  hour_meter: z.coerce.number().min(0).max(1_000_000),
  quantity: z.coerce.number().min(0).max(1_000_000).nullish(),
  cost_cents: z.coerce.number().int().min(0).max(1_000_000_000_000).optional(),
  description: z.string().max(300).nullish(),
  notes: z.string().max(1000).nullish(),
});

const healthSchedulePayloadSchema = z.object({
  id: z.string().uuid(),
  farm_id: z.string().uuid(),
  lot_id: z.string().uuid().nullish(),
  animal_id: z.string().uuid().nullish(),
  product: z.string().trim().min(1).max(120),
  interval_days: z.coerce.number().int().positive().max(3650),
  first_due_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  notes: z.string().max(1000).nullish(),
});

const healthScheduleArchiveSchema = z.object({
  schedule_id: z.string().uuid(),
});

const reportSchedulePayloadSchema = z.object({
  id: z.string().uuid(),
  report_key: z.string().trim().min(1).max(40),
  frequency: z.enum(["weekly", "monthly"]),
  weekday: z.coerce.number().int().min(0).max(6).nullish(),
  day_of_month: z.coerce.number().int().min(1).max(28).nullish(),
  next_run_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  notes: z.string().max(1000).nullish(),
});

const reportScheduleRunSchema = z.object({
  schedule_id: z.string().uuid(),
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
    "animal_update",
    "health_event",
    "reproduction_event",
    "harvest",
    "stock_transfer",
    "stock_count",
    "finance_account",
    "cost_center",
    "finance_entry",
    "finance_settle",
    "carcass_yield",
    "bank_transaction",
    "bank_match",
    "bank_ignore",
    "machine",
    "machine_log",
    "health_schedule",
    "health_schedule_archive",
    "report_schedule",
    "report_schedule_run",
    "report_schedule_archive",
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
  health_events: Row[];
  reproduction_events: Row[];
  harvests: Row[];
  finance_accounts: Row[];
  cost_centers: Row[];
  finance_entries: Row[];
  carcass_yields: Row[];
  bank_transactions: Row[];
  machines: Row[];
  machine_logs: Row[];
  health_schedules: Row[];
  report_schedules: Row[];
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

    const [
      healthEvents,
      reproductionEvents,
      harvests,
      financeAccounts,
      costCenters,
      financeEntries,
      carcassYields,
      bankTransactions,
      machines,
      machineLogs,
      healthSchedules,
      reportSchedules,
    ] = await Promise.all([
      rowsOf(
        db,
        sql`select * from health_event
            where org_id = ${orgId}
            order by applied_at desc
            limit ${BOOTSTRAP_EVENT_LIMIT + 1}`,
      ),
      rowsOf(
        db,
        sql`select * from reproduction_event
            where org_id = ${orgId}
            order by occurred_at desc
            limit ${BOOTSTRAP_EVENT_LIMIT + 1}`,
      ),
      rowsOf(
        db,
        sql`select * from harvest
            where org_id = ${orgId}
            order by harvested_at desc
            limit ${BOOTSTRAP_EVENT_LIMIT + 1}`,
      ),
      rowsOf(
        db,
        sql`select * from finance_account
            where org_id = ${orgId} and deleted_at is null
            order by name`,
      ),
      rowsOf(
        db,
        sql`select * from cost_center
            where org_id = ${orgId} and deleted_at is null
            order by name`,
      ),
      rowsOf(
        db,
        sql`select * from finance_entry
            where org_id = ${orgId} and deleted_at is null
            order by due_date desc
            limit ${BOOTSTRAP_EVENT_LIMIT + 1}`,
      ),
      rowsOf(
        db,
        sql`select * from carcass_yield
            where org_id = ${orgId}
            order by category`,
      ),
      rowsOf(
        db,
        sql`select * from bank_transaction
            where org_id = ${orgId}
            order by posted_at desc
            limit ${BOOTSTRAP_EVENT_LIMIT + 1}`,
      ),
      rowsOf(
        db,
        sql`select * from machine
            where org_id = ${orgId} and deleted_at is null
            order by name`,
      ),
      rowsOf(
        db,
        sql`select * from machine_log
            where org_id = ${orgId}
            order by occurred_at desc
            limit ${BOOTSTRAP_EVENT_LIMIT + 1}`,
      ),
      rowsOf(
        db,
        sql`select * from health_schedule
            where org_id = ${orgId}
            order by first_due_at`,
      ),
      rowsOf(
        db,
        sql`select * from report_schedule
            where org_id = ${orgId}
            order by next_run_at`,
      ),
    ]);

    const complete =
      weighings.length <= BOOTSTRAP_EVENT_LIMIT &&
      stockMovements.length <= BOOTSTRAP_EVENT_LIMIT &&
      fieldOperations.length <= BOOTSTRAP_EVENT_LIMIT &&
      fieldNotes.length <= BOOTSTRAP_EVENT_LIMIT &&
      healthEvents.length <= BOOTSTRAP_EVENT_LIMIT &&
      reproductionEvents.length <= BOOTSTRAP_EVENT_LIMIT &&
      harvests.length <= BOOTSTRAP_EVENT_LIMIT &&
      financeEntries.length <= BOOTSTRAP_EVENT_LIMIT &&
      bankTransactions.length <= BOOTSTRAP_EVENT_LIMIT &&
      machineLogs.length <= BOOTSTRAP_EVENT_LIMIT;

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
    if (healthEvents.length > BOOTSTRAP_EVENT_LIMIT) {
      healthEvents.length = BOOTSTRAP_EVENT_LIMIT;
    }
    if (reproductionEvents.length > BOOTSTRAP_EVENT_LIMIT) {
      reproductionEvents.length = BOOTSTRAP_EVENT_LIMIT;
    }
    if (harvests.length > BOOTSTRAP_EVENT_LIMIT) {
      harvests.length = BOOTSTRAP_EVENT_LIMIT;
    }
    if (financeEntries.length > BOOTSTRAP_EVENT_LIMIT) {
      financeEntries.length = BOOTSTRAP_EVENT_LIMIT;
    }
    if (bankTransactions.length > BOOTSTRAP_EVENT_LIMIT) {
      bankTransactions.length = BOOTSTRAP_EVENT_LIMIT;
    }
    if (machineLogs.length > BOOTSTRAP_EVENT_LIMIT) {
      machineLogs.length = BOOTSTRAP_EVENT_LIMIT;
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
      health_events: healthEvents,
      reproduction_events: reproductionEvents,
      harvests,
      finance_accounts: financeAccounts,
      cost_centers: costCenters,
      finance_entries: financeEntries,
      carcass_yields: carcassYields,
      bank_transactions: bankTransactions,
      machines,
      machine_logs: machineLogs,
      health_schedules: healthSchedules,
      report_schedules: reportSchedules,
    };
  });
}

export type PushItemResult = {
  client_mutation_id: string;
  status: "applied" | "duplicate" | "rejected" | "conflict";
  id?: string;
  code?: string;
  server?: Record<string, unknown>;
  conflict_id?: string;
  delta?: number;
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

  return asUser(userId, async (db) => {
    const existing = await db
      .select({ id: animal.id })
      .from(animal)
      .where(eq(animal.id, payload.id))
      .limit(1);

    if (existing.length > 0) {
      return {
        client_mutation_id: mutation.client_mutation_id,
        status: "duplicate" as const,
        id: payload.id,
      };
    }

    if (await animalLimitReached(db, orgId)) {
      return rejected(mutation.client_mutation_id, "PLAN_LIMIT");
    }

    const inserted = await db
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
      .returning({ id: animal.id });

    if (inserted.length === 0) {
      return {
        client_mutation_id: mutation.client_mutation_id,
        status: "duplicate" as const,
        id: payload.id,
      };
    }

    return {
      ...applied(payload.id),
      client_mutation_id: mutation.client_mutation_id,
    };
  });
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
        unitCostCents: payload.unit_cost_cents ?? null,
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

function animalRowToPayload(
  row: typeof animal.$inferSelect,
): Record<string, unknown> {
  return {
    id: row.id,
    farm_id: row.farmId,
    lot_id: row.lotId,
    tag: row.tag,
    sex: row.sex,
    category: row.category,
    birth_date: row.birthDate,
    status: row.status,
    row_version: Number(row.rowVersion),
  };
}

async function rememberMutation(
  orgId: string,
  mutation: SyncMutation,
  statusCode: number,
  response: PushItemResult,
): Promise<void> {
  const requestHash = createHash("sha256")
    .update(JSON.stringify(mutation.payload))
    .digest("hex");

  await getDb().execute(
    sql`insert into idempotency_key
          (org_id, key, endpoint, request_hash, status_code, response, expires_at)
        values
          (${orgId}, ${mutation.client_mutation_id}, 'sync.push', ${requestHash},
           ${statusCode}, ${JSON.stringify(response)}::jsonb,
           now() + interval '7 days')
        on conflict (org_id, key) do nothing`,
  );
}

async function readRemembered(
  orgId: string,
  clientMutationId: string,
): Promise<PushItemResult | null> {
  const rows = await rowsOf(
    getDb(),
    sql`select response from idempotency_key
        where org_id = ${orgId} and key = ${clientMutationId}
        limit 1`,
  );
  const response = rows[0]?.response;

  if (response && typeof response === "object") {
    const stored = response as PushItemResult;
    return stored.status === "applied"
      ? { ...stored, status: "duplicate" }
      : stored;
  }

  return null;
}

async function updateAnimal(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
  deviceId: string | null,
): Promise<PushItemResult> {
  const parsed = animalUpdatePayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const seenResponse = await readRemembered(
    orgId,
    mutation.client_mutation_id,
  );

  if (seenResponse) return seenResponse;
  const values: Record<string, unknown> = {};
  if (payload.tag !== undefined) values.tag = payload.tag;
  if (payload.sex !== undefined) values.sex = payload.sex;
  if (payload.category !== undefined) values.category = payload.category;
  if (Object.prototype.hasOwnProperty.call(payload, "birth_date")) {
    values.birthDate = payload.birth_date ?? null;
  }

  if (Object.keys(values).length === 0) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }

  const outcome = await asUser(userId, async (db) => {
    const updated = await db
      .update(animal)
      .set(values as Partial<typeof animal.$inferInsert>)
      .where(
        and(
          eq(animal.id, payload.id),
          eq(animal.orgId, orgId),
          eq(animal.rowVersion, payload.base_version),
        ),
      )
      .returning();

    if (updated.length > 0) {
      return { status: "applied" as const, row: updated[0] };
    }

    const [current] = await db
      .select()
      .from(animal)
      .where(and(eq(animal.id, payload.id), eq(animal.orgId, orgId)))
      .limit(1);

    if (!current) return { status: "missing" as const };
    return { status: "conflict" as const, row: current };
  });

  if (outcome.status === "applied") {
    if (payload.conflict_id) {
      // O usuário reaplicou a própria versão sobre o estado atual:
      // o conflito de origem deixa de estar pendente.
      await getDb()
        .update(syncConflict)
        .set({
          status: "resolved_local",
          resolution: {
            resolved_by_retry: true,
            row_version: Number(outcome.row.rowVersion),
          },
          resolvedBy: userId,
          resolvedAt: new Date(),
        })
        .where(
          and(
            eq(syncConflict.id, payload.conflict_id),
            eq(syncConflict.orgId, orgId),
            eq(syncConflict.status, "pending"),
          ),
        );
    }

    const result: PushItemResult = {
      client_mutation_id: mutation.client_mutation_id,
      status: "applied",
      id: payload.id,
      server: animalRowToPayload(outcome.row),
    };
    await rememberMutation(orgId, mutation, 200, result);
    return result;
  }

  if (outcome.status === "missing") {
    const result = rejected(mutation.client_mutation_id, "NOT_FOUND");
    await rememberMutation(orgId, mutation, 404, result);
    return result;
  }

  const server = animalRowToPayload(outcome.row);
  const conflictId = randomUUID();

  await getDb()
    .insert(syncConflict)
    .values({
      id: conflictId,
      orgId,
      farmId: outcome.row.farmId,
      tableName: "animal",
      rowId: payload.id,
      baseVersion: payload.base_version,
      clientPayload: { ...payload },
      serverPayload: server,
      status: "pending",
      deviceId,
    })
    .onConflictDoNothing();

  const result: PushItemResult = {
    client_mutation_id: mutation.client_mutation_id,
    status: "conflict",
    id: payload.id,
    server,
    conflict_id: conflictId,
  };

  await rememberMutation(orgId, mutation, 409, result);
  return result;
}

export async function listPendingConflicts(
  userId: string,
  orgId: string,
): Promise<Array<typeof syncConflict.$inferSelect>> {
  return asUser(userId, (db) =>
    db
      .select()
      .from(syncConflict)
      .where(
        and(
          eq(syncConflict.orgId, orgId),
          eq(syncConflict.status, "pending"),
        ),
      )
      .orderBy(desc(syncConflict.createdAt))
      .limit(50),
  );
}

export async function resolveConflict(
  userId: string,
  orgId: string,
  conflictId: string,
  mode: "local" | "server",
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await asUser(userId, async (db) => {
      const [conflict] = await db
        .select()
        .from(syncConflict)
        .where(
          and(
            eq(syncConflict.id, conflictId),
            eq(syncConflict.orgId, orgId),
          ),
        )
        .limit(1);

      if (!conflict || conflict.status !== "pending") {
        throw new ServiceError("Conflito não encontrado ou já resolvido.");
      }

      if (mode === "server") {
        await db
          .update(syncConflict)
          .set({
            status: "resolved_server",
            resolvedBy: userId,
            resolvedAt: new Date(),
          })
          .where(eq(syncConflict.id, conflictId));
        return;
      }

      const payload = conflict.clientPayload as Record<string, unknown>;
      const values: Record<string, unknown> = {};

      if (typeof payload.tag === "string") values.tag = payload.tag;
      if (payload.sex === "male" || payload.sex === "female") {
        values.sex = payload.sex;
      }
      if (typeof payload.category === "string") {
        values.category = payload.category;
      }
      if (Object.prototype.hasOwnProperty.call(payload, "birth_date")) {
        values.birthDate = payload.birth_date ?? null;
      }

      if (Object.keys(values).length === 0) {
        throw new ServiceError(
          "A versão local não tem alterações aplicáveis.",
        );
      }

      const updated = await db
        .update(animal)
        .set(values as Partial<typeof animal.$inferInsert>)
        .where(
          and(
            eq(animal.id, conflict.rowId),
            eq(animal.orgId, orgId),
          ),
        )
        .returning({ rowVersion: animal.rowVersion });

      if (updated.length === 0) {
        throw new ServiceError("Animal não encontrado.");
      }

      await db
        .update(syncConflict)
        .set({
          status: "resolved_local",
          resolution: { row_version: Number(updated[0].rowVersion) },
          resolvedBy: userId,
          resolvedAt: new Date(),
        })
        .where(eq(syncConflict.id, conflictId));
    });

    return { ok: true };
  } catch (error) {
    if (error instanceof ServiceError) {
      return { ok: false, error: error.message };
    }
    if (error instanceof Error && error.message.includes("row-level security")) {
      return {
        ok: false,
        error: "Seu perfil não permite resolver conflitos.",
      };
    }
    console.error("Falha ao resolver conflito:", error);
    return { ok: false, error: "Não foi possível resolver o conflito." };
  }
}

export async function dismissConflict(
  userId: string,
  orgId: string,
  conflictId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await asUser(userId, async (db) => {
      const [actor] = await db
        .select({ role: membership.role })
        .from(membership)
        .where(
          and(
            eq(membership.userId, userId),
            eq(membership.orgId, orgId),
            eq(membership.status, "active"),
            isNull(membership.deletedAt),
          ),
        )
        .limit(1);

      if (!actor || !canResolveConflicts(actor.role)) {
        throw new ServiceError("Seu perfil não permite descartar conflitos.");
      }

      const updated = await db
        .update(syncConflict)
        .set({
          status: "resolved_server",
          resolution: { dismissed_by_author: true },
          resolvedBy: userId,
          resolvedAt: new Date(),
        })
        .where(
          and(
            eq(syncConflict.id, conflictId),
            eq(syncConflict.orgId, orgId),
            eq(syncConflict.status, "pending"),
          ),
        )
        .returning({ id: syncConflict.id });

      if (updated.length === 0) {
        throw new ServiceError("Conflito não encontrado ou já resolvido.");
      }
    });

    return { ok: true };
  } catch (error) {
    if (error instanceof ServiceError) {
      return { ok: false, error: error.message };
    }
    console.error("Falha ao descartar conflito:", error);
    return { ok: false, error: "Não foi possível descartar o conflito." };
  }
}

async function insertHealthEvent(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
  deviceId: string | null,
): Promise<PushItemResult> {
  const parsed = healthEventPayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  if (!payload.animal_id && !payload.lot_id) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }

  const inserted = await asUser(userId, (db) =>
    db
      .insert(healthEvent)
      .values({
        id: payload.id,
        orgId,
        farmId: payload.farm_id,
        animalId: payload.animal_id ?? null,
        lotId: payload.lot_id ?? null,
        kind: payload.kind,
        product: payload.product,
        dose: payload.dose ?? null,
        appliedAt: payload.applied_at ?? new Date(),
        withdrawalDays: payload.withdrawal_days,
        notes: payload.notes ?? null,
        deviceId,
        clientMutationId: mutation.client_mutation_id,
      })
      .onConflictDoNothing({
        target: [healthEvent.orgId, healthEvent.clientMutationId],
      })
      .returning({ id: healthEvent.id }),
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

async function insertReproductionEvent(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
  deviceId: string | null,
): Promise<PushItemResult> {
  const parsed = reproductionPayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const outcome = await asUser(userId, async (db) => {
    const [animalRow] = await db
      .select({ id: animal.id, sex: animal.sex })
      .from(animal)
      .where(and(eq(animal.id, payload.animal_id), eq(animal.orgId, orgId)))
      .limit(1);

    if (!animalRow) return "missing" as const;
    if (animalRow.sex !== "female") return "not_female" as const;

    const inserted = await db
      .insert(reproductionEvent)
      .values({
        id: payload.id,
        orgId,
        farmId: payload.farm_id,
        animalId: payload.animal_id,
        kind: payload.kind,
        occurredAt: payload.occurred_at ?? new Date(),
        method: payload.method ?? null,
        result: payload.result ?? null,
        notes: payload.notes ?? null,
        deviceId,
        clientMutationId: mutation.client_mutation_id,
      })
      .onConflictDoNothing({
        target: [
          reproductionEvent.orgId,
          reproductionEvent.clientMutationId,
        ],
      })
      .returning({ id: reproductionEvent.id });

    return inserted.length === 0
      ? ("duplicate" as const)
      : ("applied" as const);
  });

  if (outcome === "missing") {
    return rejected(mutation.client_mutation_id, "INVALID_REFERENCE");
  }
  if (outcome === "not_female") {
    return rejected(mutation.client_mutation_id, "RULE_VIOLATION");
  }
  if (outcome === "duplicate") {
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

async function insertHarvest(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
  deviceId: string | null,
): Promise<PushItemResult> {
  const parsed = harvestPayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const inserted = await asUser(userId, (db) =>
    db
      .insert(harvest)
      .values({
        id: payload.id,
        orgId,
        farmId: payload.farm_id,
        fieldId: payload.field_id,
        seasonLabel: payload.season_label,
        harvestedAt: payload.harvested_at ?? new Date(),
        areaHa: String(payload.area_ha),
        quantity: String(payload.quantity),
        unit: payload.unit,
        notes: payload.notes ?? null,
        deviceId,
        clientMutationId: mutation.client_mutation_id,
      })
      .onConflictDoNothing({
        target: [harvest.orgId, harvest.clientMutationId],
      })
      .returning({ id: harvest.id }),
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

async function transferStock(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
  deviceId: string | null,
): Promise<PushItemResult> {
  const parsed = stockTransferPayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  if (payload.from_warehouse_id === payload.to_warehouse_id) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }

  const remembered = await readRemembered(orgId, mutation.client_mutation_id);
  if (remembered) return remembered;

  const occurredAt = payload.occurred_at ?? new Date();

  await asUser(userId, async (db) => {
    await db.insert(stockMovement).values([
      {
        id: payload.out_id,
        orgId,
        farmId: payload.farm_id,
        warehouseId: payload.from_warehouse_id,
        itemId: payload.item_id,
        kind: "transfer_out",
        quantity: String(payload.quantity),
        occurredAt,
        referenceType: "stock_transfer",
        referenceId: payload.id,
        reason: "Transferência",
        deviceId,
        clientMutationId: payload.out_id,
      },
      {
        id: payload.in_id,
        orgId,
        farmId: payload.farm_id,
        warehouseId: payload.to_warehouse_id,
        itemId: payload.item_id,
        kind: "transfer_in",
        quantity: String(payload.quantity),
        occurredAt,
        referenceType: "stock_transfer",
        referenceId: payload.id,
        reason: "Transferência",
        deviceId,
        clientMutationId: payload.in_id,
      },
    ]);
  });

  const result: PushItemResult = {
    client_mutation_id: mutation.client_mutation_id,
    status: "applied",
    id: payload.id,
  };
  await rememberMutation(orgId, mutation, 200, result);
  return result;
}

async function countStock(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
  deviceId: string | null,
): Promise<PushItemResult> {
  const parsed = stockCountPayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const remembered = await readRemembered(orgId, mutation.client_mutation_id);
  if (remembered) return remembered;

  const occurredAt = payload.occurred_at ?? new Date();

  const delta = await asUser(userId, async (db) => {
    const balanceRows = await rowsOf(
      db,
      sql`select coalesce(sum(
            case
              when kind in ('in','transfer_in') then quantity
              when kind in ('out','transfer_out') then -quantity
              else quantity
            end
          ), 0)::numeric as balance
          from stock_movement
          where org_id = ${orgId}
            and warehouse_id = ${payload.warehouse_id}
            and item_id = ${payload.item_id}`,
    );

    const balance = Number(balanceRows[0]?.balance ?? 0);
    const difference = payload.counted_quantity - balance;

    if (Math.abs(difference) < 0.0005) {
      return 0;
    }

    await db.insert(stockMovement).values({
      id: payload.id,
      orgId,
      farmId: payload.farm_id,
      warehouseId: payload.warehouse_id,
      itemId: payload.item_id,
      kind: "adjust",
      quantity: String(difference),
      occurredAt,
      referenceType: "stock_count",
      referenceId: payload.id,
      reason: "Inventário",
      deviceId,
      clientMutationId: payload.id,
    });

    return difference;
  });

  const result: PushItemResult = {
    client_mutation_id: mutation.client_mutation_id,
    status: "applied",
    id: payload.id,
    delta,
  };
  await rememberMutation(orgId, mutation, 200, result);
  return result;
}

async function insertFinanceAccount(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
): Promise<PushItemResult> {
  const parsed = financeAccountPayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const inserted = await asUser(userId, (db) =>
    db
      .insert(financeAccount)
      .values({
        id: payload.id,
        orgId,
        name: payload.name,
        kind: payload.kind,
        openingBalanceCents: payload.opening_balance_cents ?? 0,
      })
      .onConflictDoNothing({ target: financeAccount.id })
      .returning({ id: financeAccount.id }),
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

async function insertCostCenter(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
): Promise<PushItemResult> {
  const parsed = costCenterPayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const inserted = await asUser(userId, (db) =>
    db
      .insert(costCenter)
      .values({
        id: payload.id,
        orgId,
        farmId: payload.farm_id ?? null,
        fieldId: payload.field_id ?? null,
        lotId: payload.lot_id ?? null,
        seasonLabel: payload.season_label ?? null,
        name: payload.name,
        kind: payload.kind,
      })
      .onConflictDoNothing({ target: costCenter.id })
      .returning({ id: costCenter.id }),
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

async function insertFinanceEntry(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
  deviceId: string | null,
): Promise<PushItemResult> {
  const parsed = financeEntryPayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const inserted = await asUser(userId, (db) =>
    db
      .insert(financeEntry)
      .values({
        id: payload.id,
        orgId,
        farmId: payload.farm_id ?? null,
        costCenterId: payload.cost_center_id ?? null,
        accountId: payload.account_id ?? null,
        kind: payload.kind,
        description: payload.description,
        amountCents: payload.amount_cents,
        dueDate: payload.due_date,
        category: payload.category ?? null,
        notes: payload.notes ?? null,
        deviceId,
        clientMutationId: mutation.client_mutation_id,
      })
      .onConflictDoNothing({
        target: [financeEntry.orgId, financeEntry.clientMutationId],
      })
      .returning({ id: financeEntry.id }),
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

async function settleFinanceEntry(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
): Promise<PushItemResult> {
  const parsed = financeSettlePayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const remembered = await readRemembered(orgId, mutation.client_mutation_id);
  if (remembered) return remembered;

  const updated = await asUser(userId, (db) => {
    const values: Partial<typeof financeEntry.$inferInsert> = {
      status: "paid",
      paidAt: payload.paid_at ?? new Date(),
      updatedAt: new Date(),
    };
    if (Object.prototype.hasOwnProperty.call(payload, "account_id")) {
      values.accountId = payload.account_id ?? null;
    }

    return db
      .update(financeEntry)
      .set(values)
      .where(
        and(
          eq(financeEntry.id, payload.entry_id),
          eq(financeEntry.orgId, orgId),
          eq(financeEntry.status, "open"),
          isNull(financeEntry.deletedAt),
        ),
      )
      .returning({ id: financeEntry.id });
  });

  if (updated.length === 0) {
    return rejected(mutation.client_mutation_id, "NOT_OPEN");
  }

  const result: PushItemResult = {
    client_mutation_id: mutation.client_mutation_id,
    status: "applied",
    id: payload.entry_id,
  };
  await rememberMutation(orgId, mutation, 200, result);
  return result;
}

async function upsertCarcassYield(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
): Promise<PushItemResult> {
  const parsed = carcassYieldPayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const upserted = await asUser(userId, (db) =>
    db
      .insert(carcassYield)
      .values({
        id: payload.id,
        orgId,
        category: payload.category,
        yieldPercent: String(payload.yield_percent),
      })
      .onConflictDoUpdate({
        target: [carcassYield.orgId, carcassYield.category],
        set: {
          yieldPercent: String(payload.yield_percent),
          updatedAt: new Date(),
        },
      })
      .returning({ id: carcassYield.id }),
  );

  return {
    ...applied(upserted[0]?.id ?? payload.id),
    client_mutation_id: mutation.client_mutation_id,
  };
}

async function insertBankTransaction(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
): Promise<PushItemResult> {
  const parsed = bankTransactionPayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const inserted = await asUser(userId, (db) =>
    db
      .insert(bankTransaction)
      .values({
        id: payload.id,
        orgId,
        accountId: payload.account_id,
        postedAt: payload.posted_at,
        amountCents: payload.amount_cents,
        memo: payload.memo ?? null,
        fitid: payload.fitid,
      })
      .onConflictDoNothing({
        target: [
          bankTransaction.orgId,
          bankTransaction.accountId,
          bankTransaction.fitid,
        ],
      })
      .returning({ id: bankTransaction.id }),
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

async function matchBankTransaction(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
): Promise<PushItemResult> {
  const parsed = bankMatchPayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const remembered = await readRemembered(orgId, mutation.client_mutation_id);
  if (remembered) return remembered;

  const result = await asUser(userId, async (db) => {
    const transactionRows = await rowsOf(
      db,
      sql`select id, account_id, posted_at, amount_cents, status, finance_entry_id
          from bank_transaction
          where id = ${payload.transaction_id} and org_id = ${orgId}
          for update`,
    );
    const transaction = transactionRows[0];
    if (!transaction) {
      return rejected(mutation.client_mutation_id, "NOT_FOUND");
    }

    const entryRows = await rowsOf(
      db,
      sql`select id, kind, amount_cents, status
          from finance_entry
          where id = ${payload.entry_id} and org_id = ${orgId}
          for update`,
    );
    const entry = entryRows[0];
    if (!entry) {
      return rejected(mutation.client_mutation_id, "NOT_FOUND");
    }

    if (
      transaction.status === "matched" &&
      transaction.finance_entry_id === payload.entry_id
    ) {
      return {
        client_mutation_id: mutation.client_mutation_id,
        status: "applied" as const,
        id: payload.transaction_id,
      };
    }

    if (transaction.status !== "pending") {
      return rejected(mutation.client_mutation_id, "CONFLICT");
    }

    const amount = Number(entry.amount_cents);
    const transactionAmount = Number(transaction.amount_cents);
    const expectedKind =
      transactionAmount > 0 ? "receivable" : "payable";

    if (
      entry.kind !== expectedKind ||
      amount !== Math.abs(transactionAmount) ||
      entry.status !== "open"
    ) {
      return rejected(mutation.client_mutation_id, "CONFLICT");
    }

    const postedAt = String(transaction.posted_at).slice(0, 10);
    const paidAt = new Date(`${postedAt}T12:00:00`);

    await db
      .update(financeEntry)
      .set({
        status: "paid",
        paidAt,
        accountId: String(transaction.account_id),
      })
      .where(
        and(
          eq(financeEntry.id, payload.entry_id),
          eq(financeEntry.orgId, orgId),
        ),
      );

    await db
      .update(bankTransaction)
      .set({
        status: "matched",
        financeEntryId: payload.entry_id,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(bankTransaction.id, payload.transaction_id),
          eq(bankTransaction.orgId, orgId),
        ),
      );

    return {
      client_mutation_id: mutation.client_mutation_id,
      status: "applied" as const,
      id: payload.transaction_id,
    };
  });

  if (result.status === "applied") {
    await rememberMutation(orgId, mutation, 200, result);
  }
  return result;
}

async function ignoreBankTransaction(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
): Promise<PushItemResult> {
  const parsed = bankIgnorePayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const remembered = await readRemembered(orgId, mutation.client_mutation_id);
  if (remembered) return remembered;

  const result = await asUser(userId, async (db) => {
    const rows = await rowsOf(
      db,
      sql`select id, status from bank_transaction
          where id = ${payload.transaction_id} and org_id = ${orgId}
          for update`,
    );
    const transaction = rows[0];
    if (!transaction) {
      return rejected(mutation.client_mutation_id, "NOT_FOUND");
    }
    if (transaction.status === "matched") {
      return rejected(mutation.client_mutation_id, "CONFLICT");
    }
    if (transaction.status === "ignored") {
      return {
        client_mutation_id: mutation.client_mutation_id,
        status: "applied" as const,
        id: payload.transaction_id,
      };
    }

    await db
      .update(bankTransaction)
      .set({ status: "ignored", updatedAt: new Date() })
      .where(
        and(
          eq(bankTransaction.id, payload.transaction_id),
          eq(bankTransaction.orgId, orgId),
        ),
      );

    return {
      client_mutation_id: mutation.client_mutation_id,
      status: "applied" as const,
      id: payload.transaction_id,
    };
  });

  if (result.status === "applied") {
    await rememberMutation(orgId, mutation, 200, result);
  }
  return result;
}

async function insertMachine(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
  deviceId: string | null,
): Promise<PushItemResult> {
  const parsed = machinePayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;
  const initial = payload.initial_hour_meter ?? 0;
  const hourMeter = Math.max(initial, payload.hour_meter ?? initial);

  const inserted = await asUser(userId, (db) =>
    db
      .insert(machine)
      .values({
        id: payload.id,
        orgId,
        farmId: payload.farm_id,
        name: payload.name,
        kind: payload.kind,
        initialHourMeter: String(initial),
        hourMeter: String(hourMeter),
        serviceIntervalHours:
          payload.service_interval_hours === null ||
          payload.service_interval_hours === undefined
            ? null
            : String(payload.service_interval_hours),
        notes: payload.notes ?? null,
        deviceId,
        clientMutationId: mutation.client_mutation_id,
      })
      .onConflictDoNothing({
        target: [machine.orgId, machine.clientMutationId],
      })
      .returning({ id: machine.id }),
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

async function insertMachineLog(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
  deviceId: string | null,
): Promise<PushItemResult> {
  const parsed = machineLogPayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const result = await asUser(userId, async (db) => {
    const machineRows = await rowsOf(
      db,
      sql`select id, hour_meter from machine
          where id = ${payload.machine_id}
            and org_id = ${orgId}
            and farm_id = ${payload.farm_id}
            and deleted_at is null
          for update`,
    );

    const target = machineRows[0];
    if (!target) {
      return rejected(mutation.client_mutation_id, "NOT_FOUND");
    }

    const inserted = await db
      .insert(machineLog)
      .values({
        id: payload.id,
        orgId,
        farmId: payload.farm_id,
        machineId: payload.machine_id,
        kind: payload.kind,
        occurredAt: payload.occurred_at ?? new Date(),
        hourMeter: String(payload.hour_meter),
        quantity:
          payload.quantity === null || payload.quantity === undefined
            ? null
            : String(payload.quantity),
        costCents: payload.cost_cents ?? 0,
        description: payload.description ?? null,
        notes: payload.notes ?? null,
        deviceId,
        clientMutationId: mutation.client_mutation_id,
      })
      .onConflictDoNothing({
        target: [machineLog.orgId, machineLog.clientMutationId],
      })
      .returning({ id: machineLog.id });

    if (inserted.length === 0) {
      return {
        client_mutation_id: mutation.client_mutation_id,
        status: "duplicate" as const,
        id: payload.id,
      };
    }

    const currentHour = Number(target.hour_meter ?? 0);
    if (payload.hour_meter > currentHour) {
      await db
        .update(machine)
        .set({
          hourMeter: String(payload.hour_meter),
          updatedAt: new Date(),
        })
        .where(and(eq(machine.id, payload.machine_id), eq(machine.orgId, orgId)));
    }

    return {
      client_mutation_id: mutation.client_mutation_id,
      status: "applied" as const,
      id: payload.id,
    };
  });

  return result;
}

async function insertHealthSchedule(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
  deviceId: string | null,
): Promise<PushItemResult> {
  const parsed = healthSchedulePayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const inserted = await asUser(userId, (db) =>
    db
      .insert(healthSchedule)
      .values({
        id: payload.id,
        orgId,
        farmId: payload.farm_id,
        lotId: payload.lot_id ?? null,
        animalId: payload.animal_id ?? null,
        product: payload.product,
        intervalDays: payload.interval_days,
        firstDueAt: payload.first_due_at,
        notes: payload.notes ?? null,
        deviceId,
        clientMutationId: mutation.client_mutation_id,
      })
      .onConflictDoNothing({
        target: [healthSchedule.orgId, healthSchedule.clientMutationId],
      })
      .returning({ id: healthSchedule.id }),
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

async function archiveHealthSchedule(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
): Promise<PushItemResult> {
  const parsed = healthScheduleArchiveSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const remembered = await readRemembered(orgId, mutation.client_mutation_id);
  if (remembered) return remembered;

  const updated = await asUser(userId, (db) =>
    db
      .update(healthSchedule)
      .set({ active: false, updatedAt: new Date() })
      .where(
        and(
          eq(healthSchedule.id, payload.schedule_id),
          eq(healthSchedule.orgId, orgId),
        ),
      )
      .returning({ id: healthSchedule.id }),
  );

  if (updated.length === 0) {
    return rejected(mutation.client_mutation_id, "NOT_FOUND");
  }

  const result: PushItemResult = {
    client_mutation_id: mutation.client_mutation_id,
    status: "applied",
    id: payload.schedule_id,
  };
  await rememberMutation(orgId, mutation, 200, result);
  return result;
}

async function insertReportSchedule(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
  deviceId: string | null,
): Promise<PushItemResult> {
  const parsed = reportSchedulePayloadSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  if (
    (payload.frequency === "weekly" && payload.weekday === null) ||
    (payload.frequency === "weekly" && payload.weekday === undefined) ||
    (payload.frequency === "monthly" && payload.day_of_month === null) ||
    (payload.frequency === "monthly" && payload.day_of_month === undefined)
  ) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }

  const inserted = await asUser(userId, (db) =>
    db
      .insert(reportSchedule)
      .values({
        id: payload.id,
        orgId,
        reportKey: payload.report_key,
        frequency: payload.frequency,
        weekday: payload.weekday ?? null,
        dayOfMonth: payload.day_of_month ?? null,
        nextRunAt: payload.next_run_at,
        notes: payload.notes ?? null,
        deviceId,
        clientMutationId: mutation.client_mutation_id,
      })
      .onConflictDoNothing({
        target: [reportSchedule.orgId, reportSchedule.clientMutationId],
      })
      .returning({ id: reportSchedule.id }),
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

async function runReportSchedule(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
): Promise<PushItemResult> {
  const parsed = reportScheduleRunSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const remembered = await readRemembered(orgId, mutation.client_mutation_id);
  if (remembered) return remembered;

  const result = await asUser(userId, async (db) => {
    const rows = await rowsOf(
      db,
      sql`select id, frequency, weekday, day_of_month, active
          from report_schedule
          where id = ${payload.schedule_id} and org_id = ${orgId}
          for update`,
    );
    const schedule = rows[0];
    if (!schedule) {
      return rejected(mutation.client_mutation_id, "NOT_FOUND");
    }
    if (schedule.active === false) {
      return rejected(mutation.client_mutation_id, "CONFLICT");
    }

    const today = localDateOnly();
    const nextRunAt = advanceReportDate(
      schedule.frequency === "monthly" ? "monthly" : "weekly",
      schedule.weekday === null || schedule.weekday === undefined
        ? null
        : Number(schedule.weekday),
      schedule.day_of_month === null || schedule.day_of_month === undefined
        ? null
        : Number(schedule.day_of_month),
      today,
    );

    await db
      .update(reportSchedule)
      .set({
        lastRunAt: today,
        nextRunAt,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(reportSchedule.id, payload.schedule_id),
          eq(reportSchedule.orgId, orgId),
        ),
      );

    return {
      client_mutation_id: mutation.client_mutation_id,
      status: "applied" as const,
      id: payload.schedule_id,
    };
  });

  if (result.status === "applied") {
    await rememberMutation(orgId, mutation, 200, result);
  }
  return result;
}

async function archiveReportSchedule(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
): Promise<PushItemResult> {
  const parsed = reportScheduleRunSchema.safeParse(mutation.payload);
  if (!parsed.success) {
    return rejected(mutation.client_mutation_id, "VALIDATION_ERROR");
  }
  const payload = parsed.data;

  const remembered = await readRemembered(orgId, mutation.client_mutation_id);
  if (remembered) return remembered;

  const updated = await asUser(userId, (db) =>
    db
      .update(reportSchedule)
      .set({ active: false, updatedAt: new Date() })
      .where(
        and(
          eq(reportSchedule.id, payload.schedule_id),
          eq(reportSchedule.orgId, orgId),
        ),
      )
      .returning({ id: reportSchedule.id }),
  );

  if (updated.length === 0) {
    return rejected(mutation.client_mutation_id, "NOT_FOUND");
  }

  const result: PushItemResult = {
    client_mutation_id: mutation.client_mutation_id,
    status: "applied",
    id: payload.schedule_id,
  };
  await rememberMutation(orgId, mutation, 200, result);
  return result;
}

async function dispatchMutation(
  userId: string,
  orgId: string,
  mutation: SyncMutation,
  deviceId: string | null,
): Promise<PushItemResult> {
  switch (mutation.entity) {
    case "weighing":
      return insertWeighing(userId, orgId, mutation, deviceId);
    case "field_note":
      return insertFieldNote(userId, orgId, mutation, deviceId);
    case "animal":
      return insertAnimal(userId, orgId, mutation);
    case "animal_update":
      return updateAnimal(userId, orgId, mutation, deviceId);
    case "lot":
      return insertLot(userId, orgId, mutation);
    case "animal_move":
      return moveAnimal(userId, orgId, mutation);
    case "item":
      return insertItem(userId, orgId, mutation);
    case "warehouse":
      return insertWarehouse(userId, orgId, mutation);
    case "stock_movement":
      return insertStockMovement(userId, orgId, mutation);
    case "stock_transfer":
      return transferStock(userId, orgId, mutation, deviceId);
    case "stock_count":
      return countStock(userId, orgId, mutation, deviceId);
    case "field":
      return insertField(userId, orgId, mutation);
    case "field_operation":
      return insertFieldOperation(userId, orgId, mutation, deviceId);
    case "health_event":
      return insertHealthEvent(userId, orgId, mutation, deviceId);
    case "reproduction_event":
      return insertReproductionEvent(userId, orgId, mutation, deviceId);
    case "harvest":
      return insertHarvest(userId, orgId, mutation, deviceId);
    case "finance_account":
      return insertFinanceAccount(userId, orgId, mutation);
    case "cost_center":
      return insertCostCenter(userId, orgId, mutation);
    case "finance_entry":
      return insertFinanceEntry(userId, orgId, mutation, deviceId);
    case "finance_settle":
      return settleFinanceEntry(userId, orgId, mutation);
    case "carcass_yield":
      return upsertCarcassYield(userId, orgId, mutation);
    case "bank_transaction":
      return insertBankTransaction(userId, orgId, mutation);
    case "bank_match":
      return matchBankTransaction(userId, orgId, mutation);
    case "bank_ignore":
      return ignoreBankTransaction(userId, orgId, mutation);
    case "machine":
      return insertMachine(userId, orgId, mutation, deviceId);
    case "machine_log":
      return insertMachineLog(userId, orgId, mutation, deviceId);
    case "health_schedule":
      return insertHealthSchedule(userId, orgId, mutation, deviceId);
    case "health_schedule_archive":
      return archiveHealthSchedule(userId, orgId, mutation);
    case "report_schedule":
      return insertReportSchedule(userId, orgId, mutation, deviceId);
    case "report_schedule_run":
      return runReportSchedule(userId, orgId, mutation);
    case "report_schedule_archive":
      return archiveReportSchedule(userId, orgId, mutation);
  }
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
      const result = await dispatchMutation(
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
