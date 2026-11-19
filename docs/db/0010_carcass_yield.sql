-- ============================================================================
-- AgroGestor — Migration 0010 (R3: custo por arroba)
-- Rendimento de carcaça por categoria, por organização. É parâmetro: a UI
-- sugere 50%, o produtor ajusta conforme o frigorífico.
-- ============================================================================

begin;

create table carcass_yield (
  id            uuid primary key,
  org_id        uuid not null references organization(id) on delete cascade,
  category      text not null
                  check (category in ('calf','heifer','steer','bull','cow','ox')),
  yield_percent numeric(5,2) not null
                  check (yield_percent > 0 and yield_percent <= 100),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint carcass_yield_org_category_key unique (org_id, category),
  constraint carcass_yield_id_org_key unique (id, org_id)
);

create trigger carcass_yield_change
  after insert or update or delete on carcass_yield
  for each row execute function app.log_change();

alter table carcass_yield enable row level security;

create policy carcass_yield_read on carcass_yield
  for select using (org_id in (select app.my_org_ids()));

create policy carcass_yield_write on carcass_yield
  for all
  using      (org_id in (select app.my_org_ids(
    array['owner','admin','manager','finance']
  )))
  with check (org_id in (select app.my_org_ids(
    array['owner','admin','manager','finance']
  )));

grant select, insert, update, delete on carcass_yield to app_client;

commit;
