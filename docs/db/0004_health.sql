-- ============================================================================
-- AgroGestor — Migration 0004 (R2: sanidade)
-- Eventos de vacinação, vermifugação e tratamento com carência.
-- Append-only: correção é um novo evento.
-- ============================================================================

begin;

create type health_event_kind as enum (
  'vaccination',
  'deworming',
  'treatment',
  'other'
);

create table health_event (
  id                 uuid primary key,
  org_id             uuid not null,
  farm_id            uuid not null,
  animal_id          uuid,
  lot_id             uuid,
  kind               health_event_kind not null,
  product            text not null,
  dose               text,
  applied_at         timestamptz not null,
  withdrawal_days    integer not null default 0 check (withdrawal_days >= 0),
  notes              text,
  device_id          uuid,
  created_by         uuid default app.current_user_id(),
  client_mutation_id uuid not null,
  created_at         timestamptz not null default now(),
  constraint health_event_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint health_event_animal_fk
    foreign key (animal_id, org_id) references animal (id, org_id),
  constraint health_event_lot_fk
    foreign key (lot_id, org_id) references lot (id, org_id),
  constraint health_event_target_chk
    check (animal_id is not null or lot_id is not null),
  constraint health_event_dedup_key unique (org_id, client_mutation_id)
);

create index health_event_farm_idx on health_event (farm_id, applied_at desc);
create index health_event_animal_idx on health_event (animal_id, applied_at desc);
create index health_event_lot_idx on health_event (lot_id, applied_at desc);

create trigger health_event_change
  after insert on health_event
  for each row execute function app.log_change();

alter table health_event enable row level security;

create policy health_event_read on health_event
  for select using (farm_id in (select app.my_farm_ids()));

create policy health_event_insert on health_event
  for insert
  with check (farm_id in (select app.my_farm_ids(
    array['owner','admin','manager','agronomist','field_worker']
  )));

grant select, insert on health_event to app_client;

commit;
