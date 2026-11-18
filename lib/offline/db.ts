import Dexie, { type Table } from "dexie";

export type NoteSyncState = "pending" | "synced" | "error";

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
};

export type LocalPasture = {
  id: string;
  farm_id: string;
  name: string;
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

export type OutboxEntity = "field_note" | "weighing";

export type OutboxItem = {
  seq?: number;
  id: string;
  entity: OutboxEntity;
  op: "insert";
  payload: Record<string, unknown>;
  client_mutation_id: string;
  status: "pending" | "error";
  attempts: number;
  last_error: string | null;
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
