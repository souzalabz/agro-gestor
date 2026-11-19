import Dexie, { type Table } from "dexie";

export type NoteSyncState = "pending" | "synced" | "error";

export type AnimalSex = "male" | "female";
export type AnimalCategory =
  | "calf"
  | "heifer"
  | "steer"
  | "bull"
  | "cow"
  | "ox";

export type LocalFarm = {
  id: string;
  name: string;
  city: string | null;
  state: string | null;
  total_area_ha: string | null;
};

export type LocalField = {
  id: string;
  farm_id: string;
  name: string;
  area_ha: string | null;
};

export type LocalPasture = {
  id: string;
  farm_id: string;
  name: string;
};

export type LocalLot = {
  id: string;
  farm_id: string;
  name: string;
};

export type LocalAnimal = {
  id: string;
  farm_id: string;
  lot_id: string | null;
  tag: string;
  sex: AnimalSex;
  category: AnimalCategory;
  birth_date: string | null;
  status: string;
  row_version: number;
};

export type LocalWeighing = {
  id: string;
  farm_id: string;
  animal_id: string;
  weight_kg: string;
  measured_at: string;
};

export type LocalItem = {
  id: string;
  name: string;
  unit: string;
  kind: string;
  min_stock: string | null;
};

export type LocalWarehouse = {
  id: string;
  farm_id: string;
  name: string;
};

export type LocalStockMovement = {
  id: string;
  farm_id: string;
  warehouse_id: string;
  item_id: string;
  kind: string;
  quantity: string;
  occurred_at: string;
  reason: string | null;
  unit_cost_cents: number | null;
};

export type LocalOperation = {
  id: string;
  farm_id: string;
  field_id: string;
  kind: string;
  area_ha: string | null;
  started_at: string;
  notes: string | null;
};

export type HealthKind =
  | "vaccination"
  | "deworming"
  | "treatment"
  | "other";

export type LocalHealthEvent = {
  id: string;
  farm_id: string;
  animal_id: string | null;
  lot_id: string | null;
  kind: HealthKind;
  product: string;
  dose: string | null;
  applied_at: string;
  withdrawal_days: number;
  notes: string | null;
};

export type ReproKind =
  | "heat"
  | "insemination"
  | "pregnancy_check"
  | "calving"
  | "abortion";

export type HarvestUnit = "sc" | "kg" | "t";

export type LocalHarvest = {
  id: string;
  farm_id: string;
  field_id: string;
  season_label: string;
  harvested_at: string;
  area_ha: string;
  quantity: string;
  unit: HarvestUnit;
  notes: string | null;
};

export type FinanceKind = "payable" | "receivable";
export type FinanceStatus = "open" | "paid" | "canceled";

export type LocalFinanceAccount = {
  id: string;
  name: string;
  kind: "cash" | "bank";
  opening_balance_cents: number;
  is_active: boolean;
};

export type LocalCostCenter = {
  id: string;
  name: string;
  farm_id: string | null;
  field_id: string | null;
  lot_id: string | null;
  season_label: string | null;
  kind: string;
};

export type LocalFinanceEntry = {
  id: string;
  farm_id: string | null;
  cost_center_id: string | null;
  account_id: string | null;
  kind: FinanceKind;
  status: FinanceStatus;
  description: string;
  amount_cents: number;
  due_date: string;
  paid_at: string | null;
  category: string | null;
  notes: string | null;
};

export type LocalCarcassYield = {
  id: string;
  category: AnimalCategory;
  yield_percent: number;
};

export type BankTransactionStatus = "pending" | "matched" | "ignored";

export type LocalBankTransaction = {
  id: string;
  account_id: string;
  posted_at: string;
  amount_cents: number;
  memo: string | null;
  fitid: string;
  status: BankTransactionStatus;
  finance_entry_id: string | null;
};

export type MachineKind = "tractor" | "truck" | "implement" | "other";
export type MachineLogKind = "fuel" | "maintenance" | "service" | "other";

export type LocalMachine = {
  id: string;
  farm_id: string;
  name: string;
  kind: MachineKind;
  status: string;
  initial_hour_meter: string;
  hour_meter: string;
  service_interval_hours: string | null;
  notes: string | null;
};

export type LocalMachineLog = {
  id: string;
  farm_id: string;
  machine_id: string;
  kind: MachineLogKind;
  occurred_at: string;
  hour_meter: string;
  quantity: string | null;
  cost_cents: number;
  description: string | null;
  notes: string | null;
};

export type LocalHealthSchedule = {
  id: string;
  farm_id: string;
  lot_id: string | null;
  animal_id: string | null;
  product: string;
  interval_days: number;
  first_due_at: string;
  active: boolean;
  notes: string | null;
};

export type LocalReportSchedule = {
  id: string;
  report_key: string;
  frequency: "weekly" | "monthly";
  weekday: number | null;
  day_of_month: number | null;
  next_run_at: string;
  last_run_at: string | null;
  active: boolean;
  notes: string | null;
};

export type LocalReproEvent = {
  id: string;
  farm_id: string;
  animal_id: string;
  kind: ReproKind;
  occurred_at: string;
  method: string | null;
  result: "pregnant" | "open" | null;
  notes: string | null;
};

export type LocalNote = {
  id: string;
  farm_id: string;
  field_id: string | null;
  body: string;
  observed_at: string;
  latitude: string | null;
  longitude: string | null;
  sync_state: NoteSyncState;
};

export type OutboxEntity =
  | "field_note"
  | "weighing"
  | "animal"
  | "lot"
  | "animal_move"
  | "item"
  | "warehouse"
  | "stock_movement"
  | "field"
  | "field_operation"
  | "animal_update"
  | "health_event"
  | "reproduction_event"
  | "harvest"
  | "stock_transfer"
  | "stock_count"
  | "finance_account"
  | "cost_center"
  | "finance_entry"
  | "finance_settle"
  | "carcass_yield"
  | "bank_transaction"
  | "bank_match"
  | "bank_ignore"
  | "machine"
  | "machine_log"
  | "health_schedule"
  | "health_schedule_archive"
  | "report_schedule"
  | "report_schedule_run"
  | "report_schedule_archive";

export type OutboxItem = {
  seq?: number;
  id: string;
  entity: OutboxEntity;
  op: "insert";
  payload: Record<string, unknown>;
  client_mutation_id: string;
  status: "pending" | "error" | "conflict";
  attempts: number;
  last_error: string | null;
  server_payload?: Record<string, unknown> | null;
  conflict_id?: string | null;
  created_at: number;
};

export type MetaRow = {
  key: string;
  value: string;
};

export class AgroDB extends Dexie {
  farms!: Table<LocalFarm, string>;
  fields!: Table<LocalField, string>;
  pastures!: Table<LocalPasture, string>;
  lots!: Table<LocalLot, string>;
  animals!: Table<LocalAnimal, string>;
  weighings!: Table<LocalWeighing, string>;
  items!: Table<LocalItem, string>;
  warehouses!: Table<LocalWarehouse, string>;
  stockMovements!: Table<LocalStockMovement, string>;
  operations!: Table<LocalOperation, string>;
  healthEvents!: Table<LocalHealthEvent, string>;
  reproductionEvents!: Table<LocalReproEvent, string>;
  harvests!: Table<LocalHarvest, string>;
  financeAccounts!: Table<LocalFinanceAccount, string>;
  costCenters!: Table<LocalCostCenter, string>;
  financeEntries!: Table<LocalFinanceEntry, string>;
  carcassYields!: Table<LocalCarcassYield, string>;
  bankTransactions!: Table<LocalBankTransaction, string>;
  machines!: Table<LocalMachine, string>;
  machineLogs!: Table<LocalMachineLog, string>;
  healthSchedules!: Table<LocalHealthSchedule, string>;
  reportSchedules!: Table<LocalReportSchedule, string>;
  notes!: Table<LocalNote, string>;
  outbox!: Table<OutboxItem, number>;
  meta!: Table<MetaRow, string>;

  constructor() {
    super("agrogestor");
    this.version(1).stores({
      farms: "id, name",
      fields: "id, farm_id",
      pastures: "id, farm_id",
      notes: "id, farm_id, observed_at, sync_state",
      outbox: "++seq, client_mutation_id, status",
      meta: "key",
    });
    this.version(2).stores({
      farms: "id, name",
      fields: "id, farm_id",
      pastures: "id, farm_id",
      notes: "id, farm_id, observed_at, sync_state",
      outbox: "++seq, client_mutation_id, status",
      meta: "key",
      lots: "id, farm_id, name",
      animals: "id, farm_id, lot_id, tag",
      weighings: "id, animal_id, measured_at",
    });
    this.version(3).stores({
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
    this.version(4).stores({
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
      operations: "id, field_id, farm_id, started_at",
    });
    this.version(5).stores({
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
      operations: "id, field_id, farm_id, started_at",
      healthEvents: "id, animal_id, farm_id, applied_at",
    });
    this.version(6).stores({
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
      operations: "id, field_id, farm_id, started_at",
      healthEvents: "id, animal_id, farm_id, applied_at",
      reproductionEvents: "id, animal_id, farm_id, occurred_at",
    });
    this.version(7).stores({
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
      operations: "id, field_id, farm_id, started_at",
      healthEvents: "id, animal_id, farm_id, applied_at",
      reproductionEvents: "id, animal_id, farm_id, occurred_at",
      harvests: "id, field_id, farm_id, harvested_at",
    });
    this.version(8).stores({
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
      operations: "id, field_id, farm_id, started_at",
      healthEvents: "id, animal_id, farm_id, applied_at",
      reproductionEvents: "id, animal_id, farm_id, occurred_at",
      harvests: "id, field_id, farm_id, harvested_at",
      financeAccounts: "id, name",
      costCenters: "id, name, farm_id",
      financeEntries: "id, kind, status, due_date, farm_id",
    });
    this.version(9).stores({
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
      operations: "id, field_id, farm_id, started_at",
      healthEvents: "id, animal_id, farm_id, applied_at",
      reproductionEvents: "id, animal_id, farm_id, occurred_at",
      harvests: "id, field_id, farm_id, harvested_at",
      financeAccounts: "id, name",
      costCenters: "id, name, farm_id",
      financeEntries: "id, kind, status, due_date, farm_id",
      carcassYields: "category",
    });
    this.version(10).stores({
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
      operations: "id, field_id, farm_id, started_at",
      healthEvents: "id, animal_id, farm_id, applied_at",
      reproductionEvents: "id, animal_id, farm_id, occurred_at",
      harvests: "id, field_id, farm_id, harvested_at",
      financeAccounts: "id, name",
      costCenters: "id, name, farm_id",
      financeEntries: "id, kind, status, due_date, farm_id",
      carcassYields: "category",
      bankTransactions: "id, account_id, status, posted_at",
    });
    this.version(11).stores({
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
      operations: "id, field_id, farm_id, started_at",
      healthEvents: "id, animal_id, farm_id, applied_at",
      reproductionEvents: "id, animal_id, farm_id, occurred_at",
      harvests: "id, field_id, farm_id, harvested_at",
      financeAccounts: "id, name",
      costCenters: "id, name, farm_id",
      financeEntries: "id, kind, status, due_date, farm_id",
      carcassYields: "category",
      bankTransactions: "id, account_id, status, posted_at",
      machines: "id, farm_id, name",
      machineLogs: "id, machine_id, occurred_at",
    });
    this.version(12).stores({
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
      operations: "id, field_id, farm_id, started_at",
      healthEvents: "id, animal_id, farm_id, applied_at",
      reproductionEvents: "id, animal_id, farm_id, occurred_at",
      harvests: "id, field_id, farm_id, harvested_at",
      financeAccounts: "id, name",
      costCenters: "id, name, farm_id",
      financeEntries: "id, kind, status, due_date, farm_id",
      carcassYields: "category",
      bankTransactions: "id, account_id, status, posted_at",
      machines: "id, farm_id, name",
      machineLogs: "id, machine_id, occurred_at",
      healthSchedules: "id, farm_id, active",
    });
    this.version(13).stores({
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
      operations: "id, field_id, farm_id, started_at",
      healthEvents: "id, animal_id, farm_id, applied_at",
      reproductionEvents: "id, animal_id, farm_id, occurred_at",
      harvests: "id, field_id, farm_id, harvested_at",
      financeAccounts: "id, name",
      costCenters: "id, name, farm_id",
      financeEntries: "id, kind, status, due_date, farm_id",
      carcassYields: "category",
      bankTransactions: "id, account_id, status, posted_at",
      machines: "id, farm_id, name",
      machineLogs: "id, machine_id, occurred_at",
      healthSchedules: "id, farm_id, active",
      reportSchedules: "id, active, next_run_at",
    });
  }
}

let instance: AgroDB | null = null;

/** Só pode ser chamado no navegador. */
export function getOfflineDb(): AgroDB {
  if (typeof window === "undefined") {
    throw new Error("O banco offline existe apenas no navegador.");
  }
  instance ??= new AgroDB();
  return instance;
}
