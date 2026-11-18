-- ============================================================================
-- AgroGestor — Migration 0005 (R2: reprodução)
-- Cio, inseminação/IATF, diagnóstico de gestação, parto e aborto.
-- Append-only: correção é um novo evento.
-- ============================================================================

begin;

create type repro_event_kind as enum (
  'heat',
  'insemination',
  'pregnancy_check',
  'calving',
  'abortion'
);

create table reproduction_event (
  id                 uuid primary key,
  org_id             uuid not null,
  farm_id            uuid not null,
  animal_id          uuid not null,
  kind               repro_event_kind not null,
  occurred_at        timestamptz not null,
  method             text,
  result             text,
  notes              text,
  device_id          uuid,
  created_by         uuid default app.current_user_id(),
  client_mutation_id uuid not null,
  created_at         timestamptz not null default now(),
  constraint reproduction_event_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint reproduction_event_animal_fk
    foreign key (animal_id, org_id) references animal (id, org_id) on delete cascade,
  constraint reproduction_event_dedup_key unique (org_id, client_mutation_id),
  constraint reproduction_event_result_chk
    check (result is null or result in ('pregnant', 'open'))
);

create index reproduction_event_farm_idx
  on reproduction_event (farm_id, occurred_at desc);
create index reproduction_event_animal_idx
  on reproduction_event (animal_id, occurred_at desc);

create trigger reproduction_event_change
  after insert on reproduction_event
  for each row execute function app.log_change();

alter table reproduction_event enable row level security;

create policy reproduction_event_read on reproduction_event
  for select using (farm_id in (select app.my_farm_ids()));

create policy reproduction_event_insert on reproduction_event
  for insert
  with check (farm_id in (select app.my_farm_ids(
    array['owner','admin','manager','agronomist','field_worker']
  )));

grant select, insert on reproduction_event to app_client;

commit;
