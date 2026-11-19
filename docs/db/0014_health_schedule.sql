-- ============================================================================
-- AgroGestor — Migration 0014 (R4: vacinação programada)
-- Plano de vacinação/vermifugação por fazenda, lote ou animal. O próximo
-- vencimento é calculado a partir do último evento sanitário compatível.
-- ============================================================================

begin;

create table health_schedule (
  id                 uuid primary key,
  org_id             uuid not null,
  farm_id            uuid not null,
  lot_id             uuid,
  animal_id          uuid,
  product            text not null,
  interval_days      integer not null check (interval_days > 0 and interval_days <= 3650),
  first_due_at       date not null,
  active             boolean not null default true,
  notes              text,
  device_id          uuid,
  created_by         uuid default app.current_user_id(),
  client_mutation_id uuid not null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint health_schedule_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint health_schedule_lot_fk
    foreign key (lot_id, org_id) references lot (id, org_id),
  constraint health_schedule_animal_fk
    foreign key (animal_id, org_id) references animal (id, org_id),
  constraint health_schedule_dedup_key unique (org_id, client_mutation_id),
  constraint health_schedule_id_org_key unique (id, org_id)
);

create index health_schedule_farm_idx
  on health_schedule (farm_id, active, first_due_at);

create trigger health_schedule_change
  after insert or update or delete on health_schedule
  for each row execute function app.log_change();

alter table health_schedule enable row level security;

create policy health_schedule_read on health_schedule
  for select using (farm_id in (select app.my_farm_ids()));

create policy health_schedule_write on health_schedule
  for all
  using      (farm_id in (select app.my_farm_ids(
    array['owner','admin','manager','agronomist']
  )))
  with check (farm_id in (select app.my_farm_ids(
    array['owner','admin','manager','agronomist']
  )));

grant select, insert, update on health_schedule to app_client;

commit;
