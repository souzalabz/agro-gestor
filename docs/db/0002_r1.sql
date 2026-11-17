-- ============================================================================
-- AgroGestor — Migration 0002 (R1: núcleo offline)
-- Requisitos: 0001_r0.sql aplicado. PostgreSQL 15+.
--
-- Contém: geo (talhão/pasto como GeoJSON), catálogo agrícola, rebanho,
--         pesagem, estoque por movimento, operações de campo, diário, anexos,
--         dispositivos, change feed, conflitos e idempotência + RLS.
--
-- Regras:
--  * Eventos (weighing, stock_movement) são append-only: sem policy de UPDATE/DELETE.
--  * Saldo de estoque é derivado (view stock_balance); nunca armazenado.
--  * Cliente envia movimento, nunca saldo.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- Enumerações do R1
-- ----------------------------------------------------------------------------
create type field_status         as enum ('active','fallow','retired');
create type irrigation_kind      as enum ('none','pivot','drip','sprinkler','flood');
create type season_status        as enum ('planned','in_progress','harvested','closed');
create type operation_kind       as enum ('soil_prep','planting','spraying','fertilizing','harvest','other');
create type operation_status     as enum ('planned','in_progress','done','canceled');
create type animal_sex           as enum ('male','female');
create type animal_category      as enum ('calf','heifer','steer','bull','cow','ox');
create type animal_status        as enum ('active','sold','dead','transferred');
create type lot_status           as enum ('active','closed');
create type weighing_method      as enum ('scale','tape','estimate');
create type item_kind            as enum ('input','fuel','feed','part','other');
create type stock_movement_kind  as enum ('in','out','adjust','transfer_in','transfer_out');
create type conflict_status      as enum ('pending','resolved_local','resolved_server','merged','dismissed');

-- ============================================================================
-- Cadastros e geo
-- ============================================================================
create table field (
  id          uuid primary key,
  org_id      uuid not null,
  farm_id     uuid not null,
  name        text not null,
  code        text,
  area_ha     numeric(10,2) not null check (area_ha >= 0),
  boundary    jsonb,                         -- GeoJSON Polygon (ADR 0007)
  soil_type   text,
  irrigation  irrigation_kind not null default 'none',
  status      field_status not null default 'active',
  notes       text,
  row_version bigint not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  constraint field_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint field_id_org_key unique (id, org_id)
);

create unique index field_name_uq on field (farm_id, lower(name)) where deleted_at is null;
create index field_farm_idx on field (farm_id) where deleted_at is null;

create table pasture (
  id          uuid primary key,
  org_id      uuid not null,
  farm_id     uuid not null,
  name        text not null,
  code        text,
  area_ha     numeric(10,2) not null check (area_ha >= 0),
  boundary    jsonb,
  capacity_ua numeric(10,2) check (capacity_ua >= 0),
  notes       text,
  row_version bigint not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  constraint pasture_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint pasture_id_org_key unique (id, org_id)
);

create unique index pasture_name_uq on pasture (farm_id, lower(name)) where deleted_at is null;
create index pasture_farm_idx on pasture (farm_id) where deleted_at is null;

create table crop (
  id              uuid primary key,
  org_id          uuid not null references organization(id) on delete cascade,
  name            text not null,
  scientific_name text,
  cycle_days      integer check (cycle_days > 0),
  default_unit    text not null default 'sc',
  row_version     bigint not null default 1,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz,
  constraint crop_id_org_key unique (id, org_id)
);

create unique index crop_name_uq on crop (org_id, lower(name)) where deleted_at is null;

create table season (
  id             uuid primary key,
  org_id         uuid not null,
  farm_id        uuid not null,
  crop_id        uuid not null,
  name           text not null,
  start_date     date not null,
  end_date       date,
  status         season_status not null default 'planned',
  expected_yield numeric(12,3),
  yield_unit     text not null default 'sc',
  notes          text,
  row_version    bigint not null default 1,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  constraint season_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint season_crop_fk
    foreign key (crop_id, org_id) references crop (id, org_id),
  constraint season_dates_chk check (end_date is null or end_date >= start_date),
  constraint season_id_org_key unique (id, org_id)
);

create unique index season_name_uq on season (farm_id, lower(name)) where deleted_at is null;
create index season_farm_idx on season (farm_id, status);

-- ============================================================================
-- Pecuária
-- ============================================================================
create table lot (
  id          uuid primary key,
  org_id      uuid not null,
  farm_id     uuid not null,
  pasture_id  uuid,
  name        text not null,
  code        text,
  category    animal_category,
  status      lot_status not null default('active'),
  notes       text,
  row_version bigint not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  constraint lot_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint lot_pasture_fk
    foreign key (pasture_id, org_id) references pasture (id, org_id),
  constraint lot_id_org_key unique (id, org_id)
);

create unique index lot_name_uq on lot (farm_id, lower(name)) where deleted_at is null;
create index lot_pasture_idx on lot (pasture_id) where deleted_at is null;

create table animal (
  id          uuid primary key,
  org_id      uuid not null,
  farm_id     uuid not null,
  lot_id      uuid,
  tag         text,
  rfid        text,
  sex         animal_sex not null,
  category    animal_category not null,
  birth_date  date,
  entry_date  date,
  dam_id      uuid,
  sire_id     uuid,
  status      animal_status not null default 'active',
  exit_date   date,
  notes       text,
  row_version bigint not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  constraint animal_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint animal_lot_fk
    foreign key (lot_id, org_id) references lot (id, org_id),
  constraint animal_dam_fk
    foreign key (dam_id, org_id) references animal (id, org_id),
  constraint animal_sire_fk
    foreign key (sire_id, org_id) references animal (id, org_id),
  constraint animal_id_org_key unique (id, org_id)
);

create unique index animal_tag_uq  on animal (farm_id, tag)  where tag is not null and deleted_at is null;
create unique index animal_rfid_uq on animal (farm_id, rfid) where rfid is not null and deleted_at is null;
create index animal_farm_status_idx on animal (farm_id, status) where deleted_at is null;
create index animal_lot_idx on animal (lot_id) where status = 'active';

create table lot_membership (
  id         uuid primary key,
  org_id     uuid not null,
  farm_id    uuid not null,
  animal_id  uuid not null,
  lot_id     uuid not null,
  started_at timestamptz not null,
  ended_at   timestamptz,
  created_at timestamptz not null default now(),
  constraint lot_membership_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint lot_membership_animal_fk
    foreign key (animal_id, org_id) references animal (id, org_id) on delete cascade,
  constraint lot_membership_lot_fk
    foreign key (lot_id, org_id) references lot (id, org_id) on delete cascade,
  constraint lot_membership_dates_chk check (ended_at is null or ended_at >= started_at)
);

create unique index lot_membership_active_uq on lot_membership (animal_id) where ended_at is null;
create index lot_membership_lot_idx on lot_membership (lot_id, started_at desc);

-- Pesagem: APPEND-ONLY
create table weighing (
  id                 uuid primary key,
  org_id             uuid not null,
  farm_id            uuid not null,
  animal_id          uuid not null,
  lot_id             uuid,
  weight_kg          numeric(7,2) not null check (weight_kg > 0 and weight_kg < 3000),
  measured_at        timestamptz not null,
  method             weighing_method not null default 'scale',
  corrects_id        uuid,
  note               text,
  device_id          uuid,
  created_by         uuid default app.current_user_id(),
  client_mutation_id uuid not null,
  created_at         timestamptz not null default now(),
  constraint weighing_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint weighing_animal_fk
    foreign key (animal_id, org_id) references animal (id, org_id) on delete cascade,
  constraint weighing_lot_fk
    foreign key (lot_id, org_id) references lot (id, org_id),
  constraint weighing_dedup_key unique (org_id, client_mutation_id)
);

create index weighing_animal_idx on weighing (animal_id, measured_at desc);
create index weighing_farm_idx on weighing (farm_id, measured_at desc);

-- ============================================================================
-- Estoque
-- ============================================================================
create table item_category (
  id          uuid primary key,
  org_id      uuid not null references organization(id) on delete cascade,
  name        text not null,
  kind        item_kind not null default 'input',
  row_version bigint not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  constraint item_category_id_org_key unique (id, org_id)
);

create unique index item_category_name_uq
  on item_category (org_id, lower(name)) where deleted_at is null;

create table item (
  id             uuid primary key,
  org_id         uuid not null references organization(id) on delete cascade,
  category_id    uuid,
  name           text not null,
  sku            text,
  kind           item_kind not null default 'input',
  unit           text not null default 'kg',
  min_stock      numeric(18,3) check (min_stock >= 0),
  avg_cost_cents bigint not null default 0 check (avg_cost_cents >= 0),
  track_expiry   boolean not null default false,
  is_active      boolean not null default true,
  row_version    bigint not null default 1,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  constraint item_category_fk
    foreign key (category_id, org_id) references item_category (id, org_id),
  constraint item_id_org_key unique (id, org_id)
);

create unique index item_sku_uq on item (org_id, sku) where sku is not null and deleted_at is null;
create index item_org_name_idx on item (org_id, lower(name));

create table warehouse (
  id          uuid primary key,
  org_id      uuid not null,
  farm_id     uuid not null,
  name        text not null,
  code        text,
  row_version bigint not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  constraint warehouse_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint warehouse_id_org_key unique (id, org_id)
);

create unique index warehouse_name_uq on warehouse (farm_id, lower(name)) where deleted_at is null;

-- Movimento: APPEND-ONLY. quantity positiva, exceto 'adjust' (assinado).
create table stock_movement (
  id                 uuid primary key,
  org_id             uuid not null,
  farm_id            uuid not null,
  warehouse_id       uuid not null,
  item_id            uuid not null,
  kind               stock_movement_kind not null,
  quantity           numeric(18,3) not null check (quantity <> 0),
  unit_cost_cents    bigint check (unit_cost_cents >= 0),
  occurred_at        timestamptz not null,
  reference_type     text,
  reference_id       uuid,
  reason             text,
  note               text,
  device_id          uuid,
  created_by         uuid default app.current_user_id(),
  client_mutation_id uuid not null,
  created_at         timestamptz not null default now(),
  constraint stock_movement_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint stock_movement_warehouse_fk
    foreign key (warehouse_id, org_id) references warehouse (id, org_id),
  constraint stock_movement_item_fk
    foreign key (item_id, org_id) references item (id, org_id),
  constraint stock_movement_dedup_key unique (org_id, client_mutation_id),
  constraint stock_movement_quantity_chk check (kind = 'adjust' or quantity > 0)
);

create index stock_movement_item_idx on stock_movement (item_id, occurred_at desc);
create index stock_movement_wh_idx   on stock_movement (warehouse_id, occurred_at desc);
create index stock_movement_ref_idx  on stock_movement (reference_type, reference_id);

-- ============================================================================
-- Operações de campo e diário
-- ============================================================================
create table field_operation (
  id                 uuid primary key,
  org_id             uuid not null,
  farm_id            uuid not null,
  field_id           uuid not null,
  season_id          uuid,
  kind               operation_kind not null,
  status             operation_status not null default 'planned',
  planned_at         timestamptz,
  started_at         timestamptz,
  finished_at        timestamptz,
  area_ha            numeric(10,2) check (area_ha >= 0),
  equipment          text,
  operator_user_id   uuid references app_user(id),
  notes              text,
  device_id          uuid,
  client_mutation_id uuid not null,
  row_version        bigint not null default 1,
  created_by         uuid default app.current_user_id(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz,
  constraint field_operation_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint field_operation_field_fk
    foreign key (field_id, org_id) references field (id, org_id),
  constraint field_operation_season_fk
    foreign key (season_id, org_id) references season (id, org_id),
  constraint field_operation_dedup_key unique (org_id, client_mutation_id),
  constraint field_operation_id_org_key unique (id, org_id)
);

create index field_operation_field_idx on field_operation (field_id, started_at desc);
create index field_operation_farm_idx  on field_operation (farm_id, status);

create table operation_input (
  id                 uuid primary key,
  org_id             uuid not null,
  farm_id            uuid not null,
  field_operation_id uuid not null,
  item_id            uuid not null,
  warehouse_id       uuid not null,
  quantity           numeric(18,3) not null check (quantity > 0),
  unit               text not null,
  dose_per_ha        numeric(18,4) check (dose_per_ha >= 0),
  note               text,
  row_version        bigint not null default 1,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint operation_input_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint operation_input_operation_fk
    foreign key (field_operation_id, org_id) references field_operation (id, org_id) on delete cascade,
  constraint operation_input_item_fk
    foreign key (item_id, org_id) references item (id, org_id),
  constraint operation_input_warehouse_fk
    foreign key (warehouse_id, org_id) references warehouse (id, org_id)
);

create table field_note (
  id                 uuid primary key,
  org_id             uuid not null,
  farm_id            uuid not null,
  field_id           uuid,
  pasture_id         uuid,
  lot_id             uuid,
  body               text not null check (length(body) > 0),
  observed_at        timestamptz not null,
  latitude           numeric(9,6),
  longitude          numeric(9,6),
  weather            jsonb,
  device_id          uuid,
  client_mutation_id uuid not null,
  row_version        bigint not null default 1,
  created_by         uuid default app.current_user_id(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz,
  constraint field_note_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint field_note_field_fk
    foreign key (field_id, org_id) references field (id, org_id),
  constraint field_note_pasture_fk
    foreign key (pasture_id, org_id) references pasture (id, org_id),
  constraint field_note_lot_fk
    foreign key (lot_id, org_id) references lot (id, org_id),
  constraint field_note_dedup_key unique (org_id, client_mutation_id),
  constraint field_note_id_org_key unique (id, org_id)
);

create index field_note_farm_idx  on field_note (farm_id, observed_at desc) where deleted_at is null;
create index field_note_field_idx on field_note (field_id, observed_at desc) where deleted_at is null;

create table attachment (
  id          uuid primary key,
  org_id      uuid not null,
  farm_id     uuid not null,
  owner_type  text not null check (owner_type in
                ('farm','field','field_note','field_operation','animal','weighing','stock_movement')),
  owner_id    uuid not null,
  storage_key text not null unique,
  mime_type   text not null,
  size_bytes  bigint not null check (size_bytes > 0),
  checksum    text,
  width       integer,
  height      integer,
  created_by  uuid default app.current_user_id(),
  created_at  timestamptz not null default now(),
  constraint attachment_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade
);

create index attachment_owner_idx on attachment (owner_type, owner_id);

-- ============================================================================
-- Infraestrutura de sincronização
-- ============================================================================
create table device (
  id            uuid primary key,
  user_id       uuid not null references app_user(id) on delete cascade,
  name          text,
  platform      text,
  app_version   text,
  last_sync_seq bigint not null default 0,
  last_sync_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index device_user_idx on device (user_id);

create table change_log (
  seq        bigint generated always as identity primary key,
  org_id     uuid not null,
  farm_id    uuid,
  table_name text not null,
  row_id     uuid not null,
  op         char(1) not null check (op in ('I','U','D')),
  row_data   jsonb,
  changed_by uuid,
  changed_at timestamptz not null default now()
);

create index change_log_org_seq_idx  on change_log (org_id, seq);
create index change_log_row_idx      on change_log (org_id, table_name, row_id, seq desc);
create index change_log_farm_seq_idx on change_log (farm_id, seq) where farm_id is not null;

create table sync_conflict (
  id             uuid primary key,
  org_id         uuid not null,
  farm_id        uuid,
  table_name     text not null,
  row_id         uuid not null,
  base_version   bigint,
  client_payload jsonb not null,
  server_payload jsonb not null,
  status         conflict_status not null default 'pending',
  resolution     jsonb,
  resolved_by    uuid references app_user(id),
  resolved_at    timestamptz,
  device_id      uuid,
  created_at     timestamptz not null default now()
);

create index sync_conflict_pending_idx on sync_conflict (org_id, status, created_at);

create table idempotency_key (
  org_id       uuid not null,
  key          text not null,
  endpoint     text not null,
  request_hash text not null,
  status_code  smallint,
  response     jsonb,
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null default now() + interval '7 days',
  primary key (org_id, key)
);

create index idempotency_expiry_idx on idempotency_key (expires_at);

-- ============================================================================
-- Change feed
-- ============================================================================
create or replace function app.log_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  rec    jsonb;
  v_org  uuid;
  v_farm uuid;
begin
  rec := to_jsonb(case when tg_op = 'DELETE' then old else new end);

  v_org := coalesce(
    nullif(rec->>'org_id', '')::uuid,
    case when tg_table_name = 'organization' then (rec->>'id')::uuid end
  );
  if v_org is null then
    return null;
  end if;

  v_farm := nullif(rec->>'farm_id', '')::uuid;

  insert into change_log (org_id, farm_id, table_name, row_id, op, row_data, changed_by)
  values (
    v_org,
    v_farm,
    tg_table_name,
    (rec->>'id')::uuid,
    left(tg_op, 1),
    case when tg_op = 'DELETE' then null else rec end,
    app.current_user_id()
  );
  return null;
end;
$$;

-- ============================================================================
-- Triggers de versão
-- ============================================================================
create trigger field_touch            before update on field            for each row execute function app.touch_versioned();
create trigger pasture_touch          before update on pasture          for each row execute function app.touch_versioned();
create trigger crop_touch             before update on crop             for each row execute function app.touch_versioned();
create trigger season_touch           before update on season           for each row execute function app.touch_versioned();
create trigger lot_touch              before update on lot              for each row execute function app.touch_versioned();
create trigger animal_touch           before update on animal           for each row execute function app.touch_versioned();
create trigger item_category_touch    before update on item_category    for each row execute function app.touch_versioned();
create trigger item_touch             before update on item             for each row execute function app.touch_versioned();
create trigger warehouse_touch        before update on warehouse        for each row execute function app.touch_versioned();
create trigger field_operation_touch  before update on field_operation  for each row execute function app.touch_versioned();
create trigger operation_input_touch  before update on operation_input  for each row execute function app.touch_versioned();
create trigger field_note_touch       before update on field_note       for each row execute function app.touch_versioned();
create trigger device_touch           before update on device           for each row execute function app.touch_updated();

-- ============================================================================
-- Change feed (R0 + R1)
-- ============================================================================
create trigger organization_change   after insert or update or delete on organization   for each row execute function app.log_change();
create trigger farm_change           after insert or update or delete on farm           for each row execute function app.log_change();
create trigger membership_change     after insert or update or delete on membership     for each row execute function app.log_change();
create trigger membership_farm_change after insert or delete on membership_farm          for each row execute function app.log_change();
create trigger invitation_change     after insert or update or delete on invitation     for each row execute function app.log_change();
create trigger invitation_farm_change after insert or delete on invitation_farm         for each row execute function app.log_change();

create trigger field_change          after insert or update or delete on field          for each row execute function app.log_change();
create trigger pasture_change        after insert or update or delete on pasture        for each row execute function app.log_change();
create trigger crop_change           after insert or update or delete on crop           for each row execute function app.log_change();
create trigger season_change         after insert or update or delete on season         for each row execute function app.log_change();
create trigger lot_change            after insert or update or delete on lot            for each row execute function app.log_change();
create trigger animal_change         after insert or update or delete on animal         for each row execute function app.log_change();
create trigger lot_membership_change after insert or update or delete on lot_membership for each row execute function app.log_change();
create trigger weighing_change       after insert on weighing                            for each row execute function app.log_change();
create trigger item_category_change  after insert or update or delete on item_category  for each row execute function app.log_change();
create trigger item_change           after insert or update or delete on item           for each row execute function app.log_change();
create trigger warehouse_change      after insert or update or delete on warehouse      for each row execute function app.log_change();
create trigger stock_movement_change after insert on stock_movement                      for each row execute function app.log_change();
create trigger field_operation_change after insert or update or delete on field_operation for each row execute function app.log_change();
create trigger operation_input_change after insert or update or delete on operation_input for each row execute function app.log_change();
create trigger field_note_change     after insert or update or delete on field_note     for each row execute function app.log_change();
create trigger attachment_change     after insert or update or delete on attachment     for each row execute function app.log_change();

-- ============================================================================
-- Views derivadas
-- ============================================================================
create view stock_balance with (security_invoker = true) as
select
  m.org_id,
  m.farm_id,
  m.warehouse_id,
  m.item_id,
  sum(case
        when m.kind in ('in','transfer_in')  then  m.quantity
        when m.kind in ('out','transfer_out') then -m.quantity
        else m.quantity
      end) as quantity
from stock_movement m
group by m.org_id, m.farm_id, m.warehouse_id, m.item_id;

create view v_lot_headcount with (security_invoker = true) as
select
  l.org_id,
  l.farm_id,
  l.id as lot_id,
  count(a.id) as head_count
from lot l
left join animal a
  on a.lot_id = l.id
 and a.status = 'active'
 and a.deleted_at is null
group by l.org_id, l.farm_id, l.id;

create view v_animal_latest_weighing with (security_invoker = true) as
select distinct on (w.animal_id)
  w.org_id, w.farm_id, w.animal_id, w.weight_kg, w.measured_at, w.id as weighing_id
from weighing w
order by w.animal_id, w.measured_at desc, w.created_at desc;

create view v_animal_gmd with (security_invoker = true) as
with w as (
  select
    animal_id, org_id, farm_id, weight_kg, measured_at,
    lag(weight_kg)  over (partition by animal_id order by measured_at, created_at) as prev_weight_kg,
    lag(measured_at) over (partition by animal_id order by measured_at, created_at) as prev_measured_at
  from weighing
)
select
  animal_id, org_id, farm_id, weight_kg, measured_at, prev_weight_kg, prev_measured_at,
  round(
    ((weight_kg - prev_weight_kg)::numeric
      / nullif(extract(epoch from (measured_at - prev_measured_at)) / 86400.0, 0))::numeric,
    3
  ) as gmd_kg_day
from w
where prev_measured_at is not null;

-- ============================================================================
-- RLS
-- ============================================================================
alter table field            enable row level security;
alter table pasture          enable row level security;
alter table crop             enable row level security;
alter table season           enable row level security;
alter table lot              enable row level security;
alter table animal           enable row level security;
alter table lot_membership   enable row level security;
alter table weighing         enable row level security;
alter table item_category    enable row level security;
alter table item             enable row level security;
alter table warehouse        enable row level security;
alter table stock_movement   enable row level security;
alter table field_operation  enable row level security;
alter table operation_input  enable row level security;
alter table field_note       enable row level security;
alter table attachment       enable row level security;
alter table device           enable row level security;
alter table change_log       enable row level security;
alter table sync_conflict    enable row level security;
alter table idempotency_key  enable row level security;

-- Talhão
create policy field_read on field
  for select using (farm_id in (select app.my_farm_ids()));

create policy field_write on field
  for all
  using      (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist'])))
  with check (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist'])));

-- Pasto
create policy pasture_read on pasture
  for select using (farm_id in (select app.my_farm_ids()));

create policy pasture_write on pasture
  for all
  using      (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist'])))
  with check (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist'])));

-- Cultura (catálogo da organização)
create policy crop_read on crop
  for select using (org_id in (select app.my_org_ids()));

create policy crop_write on crop
  for all
  using      (org_id in (select app.my_org_ids(array['owner','admin','manager','agronomist'])))
  with check (org_id in (select app.my_org_ids(array['owner','admin','manager','agronomist'])));

-- Safra
create policy season_read on season
  for select using (farm_id in (select app.my_farm_ids()));

create policy season_write on season
  for all
  using      (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist'])))
  with check (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist'])));

-- Lote
create policy lot_read on lot
  for select using (farm_id in (select app.my_farm_ids()));

create policy lot_write on lot
  for all
  using      (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist','field_worker'])))
  with check (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist','field_worker'])));

-- Animal
create policy animal_read on animal
  for select using (farm_id in (select app.my_farm_ids()));

create policy animal_write on animal
  for all
  using      (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist','field_worker'])))
  with check (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist','field_worker'])));

-- Histórico de lote
create policy lot_membership_read on lot_membership
  for select using (farm_id in (select app.my_farm_ids()));

create policy lot_membership_write on lot_membership
  for all
  using      (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist','field_worker'])))
  with check (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist','field_worker'])));

-- Pesagem: append-only
create policy weighing_read on weighing
  for select using (farm_id in (select app.my_farm_ids()));

create policy weighing_insert on weighing
  for insert
  with check (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist','field_worker'])));

-- Estoque
create policy item_category_read on item_category
  for select using (org_id in (select app.my_org_ids()));

create policy item_category_write on item_category
  for all
  using      (org_id in (select app.my_org_ids(array['owner','admin','manager'])))
  with check (org_id in (select app.my_org_ids(array['owner','admin','manager'])));

create policy item_read on item
  for select using (org_id in (select app.my_org_ids()));

create policy item_write on item
  for all
  using      (org_id in (select app.my_org_ids(array['owner','admin','manager'])))
  with check (org_id in (select app.my_org_ids(array['owner','admin','manager'])));

create policy warehouse_read on warehouse
  for select using (farm_id in (select app.my_farm_ids()));

create policy warehouse_write on warehouse
  for all
  using      (farm_id in (select app.my_farm_ids(array['owner','admin','manager'])))
  with check (farm_id in (select app.my_farm_ids(array['owner','admin','manager'])));

-- Movimento: append-only
create policy stock_movement_read on stock_movement
  for select using (farm_id in (select app.my_farm_ids()));

create policy stock_movement_insert on stock_movement
  for insert
  with check (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist','field_worker'])));

-- Operações
create policy field_operation_read on field_operation
  for select using (farm_id in (select app.my_farm_ids()));

create policy field_operation_write on field_operation
  for all
  using      (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist','field_worker'])))
  with check (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist','field_worker'])));

create policy operation_input_read on operation_input
  for select using (farm_id in (select app.my_farm_ids()));

create policy operation_input_write on operation_input
  for all
  using      (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist','field_worker'])))
  with check (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist','field_worker'])));

-- Diário e anexos
create policy field_note_read on field_note
  for select using (farm_id in (select app.my_farm_ids()));

create policy field_note_write on field_note
  for all
  using      (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist','field_worker'])))
  with check (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist','field_worker'])));

create policy attachment_read on attachment
  for select using (farm_id in (select app.my_farm_ids()));

create policy attachment_write on attachment
  for all
  using      (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist','field_worker'])))
  with check (farm_id in (select app.my_farm_ids(array['owner','admin','manager','agronomist','field_worker'])));

-- Dispositivo: somente o próprio dono
create policy device_read on device
  for select using (user_id = app.current_user_id());

create policy device_write on device
  for all
  using      (user_id = app.current_user_id())
  with check (user_id = app.current_user_id());

-- Change feed: escopo por fazenda ou organização
create policy change_log_read on change_log
  for select
  using (
    (farm_id is not null and farm_id in (select app.my_farm_ids()))
    or (farm_id is null and org_id in (select app.my_org_ids()))
  );

-- Conflitos: gestão
create policy sync_conflict_read on sync_conflict
  for select using (org_id in (select app.my_org_ids(array['owner','admin','manager'])));

create policy sync_conflict_write on sync_conflict
  for all
  using      (org_id in (select app.my_org_ids(array['owner','admin','manager'])))
  with check (org_id in (select app.my_org_ids(array['owner','admin','manager'])));

-- idempotency_key: sem policy => somente app_service

-- ============================================================================
-- Grants
-- ============================================================================
grant select, insert, update, delete on
  field, pasture, crop, season, lot, animal, lot_membership, weighing,
  item_category, item, warehouse, stock_movement, field_operation,
  operation_input, field_note, attachment, device, change_log,
  sync_conflict, idempotency_key
to app_client;

grant usage, select on all sequences in schema public to app_client;
grant all on all tables in schema public to app_service;

commit;
