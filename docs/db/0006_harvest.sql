-- ============================================================================
-- AgroGestor — Migration 0006 (R2: colheita)
-- Colheita por talhão com rótulo de safra, área, quantidade e unidade.
-- append-only: correção é um novo registro.
-- ============================================================================

begin;

create table harvest (
  id                 uuid primary key,
  org_id             uuid not null,
  farm_id            uuid not null,
  field_id           uuid not null,
  season_label       text not null,
  harvested_at       timestamptz not null,
  area_ha            numeric(10,2) not null check (area_ha > 0),
  quantity           numeric(18,3) not null check (quantity > 0),
  unit               text not null default 'sc'
                       check (unit in ('sc', 'kg', 't')),
  notes              text,
  device_id          uuid,
  created_by         uuid default app.current_user_id(),
  client_mutation_id uuid not null,
  created_at         timestamptz not null default now(),
  constraint harvest_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint harvest_field_fk
    foreign key (field_id, org_id) references field (id, org_id),
  constraint harvest_dedup_key unique (org_id, client_mutation_id)
);

create index harvest_farm_idx on harvest (farm_id, harvested_at desc);
create index harvest_field_idx on harvest (field_id, harvested_at desc);
create index harvest_season_idx on harvest (org_id, season_label);

create trigger harvest_change
  after insert on harvest
  for each row execute function app.log_change();

alter table harvest enable row level security;

create policy harvest_read on harvest
  for select using (farm_id in (select app.my_farm_ids()));

create policy harvest_insert on harvest
  for insert
  with check (farm_id in (select app.my_farm_ids(
    array['owner','admin','manager','agronomist','field_worker']
  )));

grant select, insert on harvest to app_client;

commit;
