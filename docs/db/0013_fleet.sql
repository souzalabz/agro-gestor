-- ============================================================================
-- AgroGestor — Migration 0013 (R4: frota)
-- Máquinas, apontamentos de horímetro/combustível/manutenção e plano
-- preventivo por intervalo de horas.
-- ============================================================================

begin;

create table machine (
  id                     uuid primary key,
  org_id                 uuid not null,
  farm_id                uuid not null,
  name                   text not null,
  kind                   text not null default 'tractor'
                           check (kind in ('tractor','truck','implement','other')),
  status                 text not null default 'active'
                           check (status in ('active','maintenance','sold')),
  initial_hour_meter     numeric(12,1) not null default 0
                           check (initial_hour_meter >= 0),
  hour_meter             numeric(12,1) not null default 0
                           check (hour_meter >= 0),
  service_interval_hours numeric(10,1)
                           check (service_interval_hours is null or service_interval_hours > 0),
  notes                  text,
  device_id              uuid,
  created_by             uuid default app.current_user_id(),
  client_mutation_id     uuid not null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  deleted_at             timestamptz,
  constraint machine_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint machine_dedup_key unique (org_id, client_mutation_id),
  constraint machine_id_org_key unique (id, org_id)
);

create index machine_farm_idx on machine (farm_id, name);

create trigger machine_change
  after insert or update or delete on machine
  for each row execute function app.log_change();

alter table machine enable row level security;

create policy machine_read on machine
  for select using (farm_id in (select app.my_farm_ids()));

create policy machine_write on machine
  for all
  using      (farm_id in (select app.my_farm_ids(
    array['owner','admin','manager']
  )))
  with check (farm_id in (select app.my_farm_ids(
    array['owner','admin','manager']
  )));

grant select, insert, update, delete on machine to app_client;

create table machine_log (
  id                 uuid primary key,
  org_id             uuid not null,
  farm_id            uuid not null,
  machine_id         uuid not null,
  kind               text not null default 'service'
                       check (kind in ('fuel','maintenance','service','other')),
  occurred_at        timestamptz not null,
  hour_meter         numeric(12,1) not null check (hour_meter >= 0),
  quantity           numeric(14,3)
                       check (quantity is null or quantity >= 0),
  cost_cents         bigint not null default 0 check (cost_cents >= 0),
  description        text,
  notes              text,
  device_id          uuid,
  created_by         uuid default app.current_user_id(),
  client_mutation_id uuid not null,
  created_at         timestamptz not null default now(),
  constraint machine_log_machine_fk
    foreign key (machine_id, org_id) references machine (id, org_id) on delete cascade,
  constraint machine_log_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint machine_log_dedup_key unique (org_id, client_mutation_id),
  constraint machine_log_id_org_key unique (id, org_id)
);

create index machine_log_machine_idx
  on machine_log (machine_id, occurred_at desc);
create index machine_log_farm_idx
  on machine_log (farm_id, occurred_at desc);

create trigger machine_log_change
  after insert or update or delete on machine_log
  for each row execute function app.log_change();

alter table machine_log enable row level security;

create policy machine_log_read on machine_log
  for select using (farm_id in (select app.my_farm_ids()));

create policy machine_log_write on machine_log
  for all
  using      (farm_id in (select app.my_farm_ids(
    array['owner','admin','manager']
  )))
  with check (farm_id in (select app.my_farm_ids(
    array['owner','admin','manager']
  )));

grant select, insert, update, delete on machine_log to app_client;

commit;
