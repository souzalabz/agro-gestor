import {
  bigint,
  boolean,
  char,
  date,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const orgStatus = pgEnum("org_status", [
  "trial",
  "active",
  "past_due",
  "canceled",
  "suspended",
]);

export const membershipRole = pgEnum("membership_role", [
  "owner",
  "admin",
  "manager",
  "agronomist",
  "field_worker",
  "finance",
  "readonly",
]);

export const membershipStatus = pgEnum("membership_status", [
  "invited",
  "active",
  "suspended",
  "removed",
]);

export const invitationStatus = pgEnum("invitation_status", [
  "pending",
  "accepted",
  "revoked",
  "expired",
]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
};

export const plan = pgTable("plan", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  tagline: text("tagline"),
  description: text("description"),
  limits: jsonb("limits").$type<Record<string, unknown>>().notNull().default({}),
  features: jsonb("features").$type<string[]>().notNull().default([]),
  priceCents: integer("price_cents").notNull().default(0),
  annualPriceCents: integer("annual_price_cents").notNull().default(0),
  currency: char("currency", { length: 3 }).notNull().default("BRL"),
  billingInterval: text("billing_interval").notNull().default("month"),
  recommended: boolean("recommended").notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  ...timestamps,
});

export const appUser = pgTable("app_user", {
  id: uuid("id").primaryKey(),
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  fullName: text("full_name").notNull().default(""),
  phone: text("phone"),
  isPlatformAdmin: boolean("is_platform_admin").notNull().default(false),
  locale: text("locale").notNull().default("pt-BR"),
  avatarUrl: text("avatar_url"),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  ...timestamps,
});

export const organization = pgTable("organization", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull(),
  planCode: text("plan_code")
    .notNull()
    .references(() => plan.code),
  status: orgStatus("status").notNull().default("trial"),
  billingEmail: text("billing_email"),
  billingCycle: text("billing_cycle").notNull().default("month"),
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
  onboardingCompletedAt: timestamp("onboarding_completed_at", {
    withTimezone: true,
  }),
  settings: jsonb("settings").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const farm = pgTable("farm", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  code: text("code"),
  timezone: text("timezone").notNull().default("America/Sao_Paulo"),
  country: char("country", { length: 2 }).notNull().default("BR"),
  state: text("state"),
  city: text("city"),
  latitude: numeric("latitude", { precision: 9, scale: 6 }),
  longitude: numeric("longitude", { precision: 9, scale: 6 }),
  totalAreaHa: numeric("total_area_ha", { precision: 12, scale: 2 }),
  notes: text("notes"),
  rowVersion: bigint("row_version", { mode: "number" }).notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const session = pgTable("session", {
  id: uuid("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => appUser.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  activeOrgId: uuid("active_org_id"),
  userAgent: text("user_agent"),
  ip: text("ip"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const membership = pgTable("membership", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => appUser.id, { onDelete: "cascade" }),
  role: membershipRole("role").notNull(),
  status: membershipStatus("status").notNull().default("active"),
  invitedBy: uuid("invited_by"),
  joinedAt: timestamp("joined_at", { withTimezone: true }),
  rowVersion: bigint("row_version", { mode: "number" }).notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const membershipFarm = pgTable("membership_farm", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  membershipId: uuid("membership_id").notNull(),
  farmId: uuid("farm_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const invitation = pgTable("invitation", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: membershipRole("role").notNull(),
  tokenHash: text("token_hash").notNull(),
  status: invitationStatus("status").notNull().default("pending"),
  invitedBy: uuid("invited_by").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  acceptedBy: uuid("accepted_by"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const invitationFarm = pgTable("invitation_farm", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  invitationId: uuid("invitation_id").notNull(),
  farmId: uuid("farm_id").notNull(),
});

export const auditLog = pgTable("audit_log", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  orgId: uuid("org_id"),
  actorUserId: uuid("actor_user_id"),
  tableName: text("table_name").notNull(),
  rowId: uuid("row_id"),
  action: char("action", { length: 1 }).notNull(),
  before: jsonb("before"),
  after: jsonb("after"),
  occurredAt: timestamp("occurred_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type UserRow = typeof appUser.$inferSelect;
export type OrganizationRow = typeof organization.$inferSelect;
export type FarmRow = typeof farm.$inferSelect;
export type MembershipRow = typeof membership.$inferSelect;
export type InvitationRow = typeof invitation.$inferSelect;
export type SessionRow = typeof session.$inferSelect;
export type Role = (typeof membershipRole.enumValues)[number];

export const weighingMethod = pgEnum("weighing_method", [
  "scale",
  "tape",
  "estimate",
]);

export const weighing = pgTable("weighing", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  farmId: uuid("farm_id").notNull(),
  animalId: uuid("animal_id").notNull(),
  lotId: uuid("lot_id"),
  weightKg: numeric("weight_kg", { precision: 7, scale: 2 }).notNull(),
  measuredAt: timestamp("measured_at", { withTimezone: true }).notNull(),
  method: weighingMethod("method").notNull().default("scale"),
  correctsId: uuid("corrects_id"),
  note: text("note"),
  deviceId: uuid("device_id"),
  createdBy: uuid("created_by"),
  clientMutationId: uuid("client_mutation_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const fieldNote = pgTable("field_note", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  farmId: uuid("farm_id").notNull(),
  fieldId: uuid("field_id"),
  pastureId: uuid("pasture_id"),
  lotId: uuid("lot_id"),
  body: text("body").notNull(),
  observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
  latitude: numeric("latitude", { precision: 9, scale: 6 }),
  longitude: numeric("longitude", { precision: 9, scale: 6 }),
  weather: jsonb("weather"),
  deviceId: uuid("device_id"),
  clientMutationId: uuid("client_mutation_id").notNull(),
  rowVersion: bigint("row_version", { mode: "number" }).notNull().default(1),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const changeLog = pgTable("change_log", {
  seq: bigint("seq", { mode: "number" })
    .primaryKey()
    .generatedAlwaysAsIdentity(),
  orgId: uuid("org_id").notNull(),
  farmId: uuid("farm_id"),
  tableName: text("table_name").notNull(),
  rowId: uuid("row_id").notNull(),
  op: char("op", { length: 1 }).notNull(),
  rowData: jsonb("row_data"),
  changedBy: uuid("changed_by"),
  changedAt: timestamp("changed_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const animalSex = pgEnum("animal_sex", ["male", "female"]);

export const animalCategory = pgEnum("animal_category", [
  "calf",
  "heifer",
  "steer",
  "bull",
  "cow",
  "ox",
]);

export const animalStatus = pgEnum("animal_status", [
  "active",
  "sold",
  "dead",
  "transferred",
]);

export const animal = pgTable("animal", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  farmId: uuid("farm_id").notNull(),
  lotId: uuid("lot_id"),
  tag: text("tag"),
  rfid: text("rfid"),
  sex: animalSex("sex").notNull(),
  category: animalCategory("category").notNull(),
  birthDate: text("birth_date"),
  entryDate: text("entry_date"),
  damId: uuid("dam_id"),
  sireId: uuid("sire_id"),
  status: animalStatus("status").notNull().default("active"),
  exitDate: text("exit_date"),
  notes: text("notes"),
  rowVersion: bigint("row_version", { mode: "number" }).notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const lotStatus = pgEnum("lot_status", ["active", "closed"]);

export const lot = pgTable("lot", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  farmId: uuid("farm_id").notNull(),
  pastureId: uuid("pasture_id"),
  name: text("name").notNull(),
  code: text("code"),
  category: animalCategory("category"),
  status: lotStatus("status").notNull().default("active"),
  notes: text("notes"),
  rowVersion: bigint("row_version", { mode: "number" }).notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const lotMembership = pgTable("lot_membership", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  farmId: uuid("farm_id").notNull(),
  animalId: uuid("animal_id").notNull(),
  lotId: uuid("lot_id").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const itemKind = pgEnum("item_kind", [
  "input",
  "fuel",
  "feed",
  "part",
  "other",
]);

export const stockMovementKind = pgEnum("stock_movement_kind", [
  "in",
  "out",
  "adjust",
  "transfer_in",
  "transfer_out",
]);

export const item = pgTable("item", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  categoryId: uuid("category_id"),
  name: text("name").notNull(),
  sku: text("sku"),
  kind: itemKind("kind").notNull().default("input"),
  unit: text("unit").notNull().default("kg"),
  minStock: numeric("min_stock", { precision: 18, scale: 3 }),
  avgCostCents: bigint("avg_cost_cents", { mode: "number" })
    .notNull()
    .default(0),
  trackExpiry: boolean("track_expiry").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  rowVersion: bigint("row_version", { mode: "number" }).notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const warehouse = pgTable("warehouse", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  farmId: uuid("farm_id").notNull(),
  name: text("name").notNull(),
  code: text("code"),
  rowVersion: bigint("row_version", { mode: "number" }).notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const stockMovement = pgTable("stock_movement", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  farmId: uuid("farm_id").notNull(),
  warehouseId: uuid("warehouse_id").notNull(),
  itemId: uuid("item_id").notNull(),
  kind: stockMovementKind("kind").notNull(),
  quantity: numeric("quantity", { precision: 18, scale: 3 }).notNull(),
  unitCostCents: bigint("unit_cost_cents", { mode: "number" }),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  referenceType: text("reference_type"),
  referenceId: uuid("reference_id"),
  reason: text("reason"),
  note: text("note"),
  deviceId: uuid("device_id"),
  createdBy: uuid("created_by"),
  clientMutationId: uuid("client_mutation_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const fieldStatus = pgEnum("field_status", [
  "active",
  "fallow",
  "retired",
]);

export const irrigationKind = pgEnum("irrigation_kind", [
  "none",
  "pivot",
  "drip",
  "sprinkler",
  "flood",
]);

export const operationKind = pgEnum("operation_kind", [
  "soil_prep",
  "planting",
  "spraying",
  "fertilizing",
  "harvest",
  "other",
]);

export const operationStatus = pgEnum("operation_status", [
  "planned",
  "in_progress",
  "done",
  "canceled",
]);

export const field = pgTable("field", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  farmId: uuid("farm_id").notNull(),
  name: text("name").notNull(),
  code: text("code"),
  areaHa: numeric("area_ha", { precision: 10, scale: 2 }).notNull(),
  boundary: jsonb("boundary"),
  soilType: text("soil_type"),
  irrigation: irrigationKind("irrigation").notNull().default("none"),
  status: fieldStatus("status").notNull().default("active"),
  notes: text("notes"),
  rowVersion: bigint("row_version", { mode: "number" }).notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const fieldOperation = pgTable("field_operation", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  farmId: uuid("farm_id").notNull(),
  fieldId: uuid("field_id").notNull(),
  seasonId: uuid("season_id"),
  kind: operationKind("kind").notNull(),
  status: operationStatus("status").notNull().default("planned"),
  plannedAt: timestamp("planned_at", { withTimezone: true }),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  areaHa: numeric("area_ha", { precision: 10, scale: 2 }),
  equipment: text("equipment"),
  operatorUserId: uuid("operator_user_id"),
  notes: text("notes"),
  deviceId: uuid("device_id"),
  clientMutationId: uuid("client_mutation_id").notNull(),
  rowVersion: bigint("row_version", { mode: "number" }).notNull().default(1),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const conflictStatus = pgEnum("conflict_status", [
  "pending",
  "resolved_local",
  "resolved_server",
  "merged",
  "dismissed",
]);

export const idempotencyKey = pgTable(
  "idempotency_key",
  {
    orgId: uuid("org_id").notNull(),
    key: text("key").notNull(),
    endpoint: text("endpoint").notNull(),
    requestHash: text("request_hash").notNull(),
    statusCode: smallint("status_code"),
    response: jsonb("response"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.orgId, table.key] })],
);

export const syncConflict = pgTable("sync_conflict", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  farmId: uuid("farm_id"),
  tableName: text("table_name").notNull(),
  rowId: uuid("row_id").notNull(),
  baseVersion: bigint("base_version", { mode: "number" }),
  clientPayload: jsonb("client_payload").notNull(),
  serverPayload: jsonb("server_payload").notNull(),
  status: conflictStatus("status").notNull().default("pending"),
  resolution: jsonb("resolution"),
  resolvedBy: uuid("resolved_by"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  deviceId: uuid("device_id"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const healthEventKind = pgEnum("health_event_kind", [
  "vaccination",
  "deworming",
  "treatment",
  "other",
]);

export const healthEvent = pgTable("health_event", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  farmId: uuid("farm_id").notNull(),
  animalId: uuid("animal_id"),
  lotId: uuid("lot_id"),
  kind: healthEventKind("kind").notNull(),
  product: text("product").notNull(),
  dose: text("dose"),
  appliedAt: timestamp("applied_at", { withTimezone: true }).notNull(),
  withdrawalDays: integer("withdrawal_days").notNull().default(0),
  notes: text("notes"),
  deviceId: uuid("device_id"),
  createdBy: uuid("created_by"),
  clientMutationId: uuid("client_mutation_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const reproEventKind = pgEnum("repro_event_kind", [
  "heat",
  "insemination",
  "pregnancy_check",
  "calving",
  "abortion",
]);

export const reproductionEvent = pgTable("reproduction_event", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  farmId: uuid("farm_id").notNull(),
  animalId: uuid("animal_id").notNull(),
  kind: reproEventKind("kind").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  method: text("method"),
  result: text("result"),
  notes: text("notes"),
  deviceId: uuid("device_id"),
  createdBy: uuid("created_by"),
  clientMutationId: uuid("client_mutation_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const harvest = pgTable("harvest", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  farmId: uuid("farm_id").notNull(),
  fieldId: uuid("field_id").notNull(),
  seasonLabel: text("season_label").notNull(),
  harvestedAt: timestamp("harvested_at", { withTimezone: true }).notNull(),
  areaHa: numeric("area_ha", { precision: 10, scale: 2 }).notNull(),
  quantity: numeric("quantity", { precision: 18, scale: 3 }).notNull(),
  unit: text("unit").notNull().default("sc"),
  notes: text("notes"),
  deviceId: uuid("device_id"),
  createdBy: uuid("created_by"),
  clientMutationId: uuid("client_mutation_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const financeKind = pgEnum("finance_kind", ["payable", "receivable"]);
export const financeStatus = pgEnum("finance_status", [
  "open",
  "paid",
  "canceled",
]);
export const financeAccountKind = pgEnum("finance_account_kind", [
  "cash",
  "bank",
]);

export const financeAccount = pgTable("finance_account", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  name: text("name").notNull(),
  kind: financeAccountKind("kind").notNull().default("bank"),
  openingBalanceCents: bigint("opening_balance_cents", { mode: "number" })
    .notNull()
    .default(0),
  isActive: boolean("is_active").notNull().default(true),
  rowVersion: bigint("row_version", { mode: "number" }).notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const costCenter = pgTable("cost_center", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  farmId: uuid("farm_id"),
  fieldId: uuid("field_id"),
  lotId: uuid("lot_id"),
  seasonLabel: text("season_label"),
  name: text("name").notNull(),
  kind: text("kind").notNull().default("general"),
  rowVersion: bigint("row_version", { mode: "number" }).notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const carcassYield = pgTable("carcass_yield", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  category: text("category").notNull(),
  yieldPercent: numeric("yield_percent", { precision: 5, scale: 2 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const bankTransactionStatus = pgEnum("bank_transaction_status", [
  "pending",
  "matched",
  "ignored",
]);

export const bankTransaction = pgTable("bank_transaction", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  accountId: uuid("account_id").notNull(),
  postedAt: date("posted_at").notNull(),
  amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
  memo: text("memo"),
  fitid: text("fitid").notNull(),
  status: bankTransactionStatus("status").notNull().default("pending"),
  financeEntryId: uuid("finance_entry_id"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const machine = pgTable("machine", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  farmId: uuid("farm_id").notNull(),
  name: text("name").notNull(),
  kind: text("kind").notNull().default("tractor"),
  status: text("status").notNull().default("active"),
  initialHourMeter: numeric("initial_hour_meter", {
    precision: 12,
    scale: 1,
  })
    .notNull()
    .default("0"),
  hourMeter: numeric("hour_meter", { precision: 12, scale: 1 })
    .notNull()
    .default("0"),
  serviceIntervalHours: numeric("service_interval_hours", {
    precision: 10,
    scale: 1,
  }),
  notes: text("notes"),
  deviceId: uuid("device_id"),
  createdBy: uuid("created_by"),
  clientMutationId: uuid("client_mutation_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const machineLog = pgTable("machine_log", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  farmId: uuid("farm_id").notNull(),
  machineId: uuid("machine_id").notNull(),
  kind: text("kind").notNull().default("service"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  hourMeter: numeric("hour_meter", { precision: 12, scale: 1 }).notNull(),
  quantity: numeric("quantity", { precision: 14, scale: 3 }),
  costCents: bigint("cost_cents", { mode: "number" }).notNull().default(0),
  description: text("description"),
  notes: text("notes"),
  deviceId: uuid("device_id"),
  createdBy: uuid("created_by"),
  clientMutationId: uuid("client_mutation_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const healthSchedule = pgTable("health_schedule", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  farmId: uuid("farm_id").notNull(),
  lotId: uuid("lot_id"),
  animalId: uuid("animal_id"),
  product: text("product").notNull(),
  intervalDays: integer("interval_days").notNull(),
  firstDueAt: date("first_due_at").notNull(),
  active: boolean("active").notNull().default(true),
  notes: text("notes"),
  deviceId: uuid("device_id"),
  createdBy: uuid("created_by"),
  clientMutationId: uuid("client_mutation_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const reportSchedule = pgTable("report_schedule", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  reportKey: text("report_key").notNull(),
  frequency: text("frequency").notNull().default("weekly"),
  weekday: integer("weekday"),
  dayOfMonth: integer("day_of_month"),
  nextRunAt: date("next_run_at").notNull(),
  lastRunAt: date("last_run_at"),
  active: boolean("active").notNull().default(true),
  notes: text("notes"),
  deviceId: uuid("device_id"),
  createdBy: uuid("created_by"),
  clientMutationId: uuid("client_mutation_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const billingInvoice = pgTable("billing_invoice", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  planCode: text("plan_code").notNull(),
  amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
  currency: char("currency", { length: 3 }).notNull().default("BRL"),
  billingCycle: text("billing_cycle").notNull().default("month"),
  periodStart: date("period_start").notNull(),
  periodEnd: date("period_end").notNull(),
  dueDate: date("due_date").notNull(),
  status: text("status").notNull().default("open"),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  method: text("method").notNull().default("manual"),
  notes: text("notes"),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const financeEntry = pgTable("finance_entry", {
  id: uuid("id").primaryKey(),
  orgId: uuid("org_id").notNull(),
  farmId: uuid("farm_id"),
  costCenterId: uuid("cost_center_id"),
  accountId: uuid("account_id"),
  kind: financeKind("kind").notNull(),
  status: financeStatus("status").notNull().default("open"),
  description: text("description").notNull(),
  amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
  dueDate: date("due_date").notNull(),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  category: text("category"),
  notes: text("notes"),
  deviceId: uuid("device_id"),
  createdBy: uuid("created_by"),
  clientMutationId: uuid("client_mutation_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});
