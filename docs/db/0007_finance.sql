-- ============================================================================
-- AgroGestor — Migration 0007 (R3: financeiro)
-- Contas (caixa/banco), centros de custo e contas a pagar/receber.
-- ============================================================================

begin;

create type finance_kind as enum ('payable', 'receivable');
create type finance_status as enum ('open', 'paid', 'canceled');
create type finance_account_kind as enum ('cash', 'bank');

create table finance_account (
  id                    uuid primary key,
  org_id                uuid not null references organization(id) on delete cascade,
  name                  text not null,
  kind                  finance_account_kind not null default 'bank',
  opening_balance_cents bigint not null default 0,
  is_active             boolean not null default true,
  row_version           bigint not null default 1,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  deleted_at            timestamptz,
  constraint finance_account_id_org_key unique (id, org_id)
);

create unique index finance_account_name_uq
  on finance_account (org_id, lower(name)) where deleted_at is null;

create table cost_center (
  id          uuid primary key,
  org_id      uuid not null,
  farm_id     uuid,
  name        text not null,
  kind        text not null default 'general'
                check (kind in ('general','field','lot','activity')),
  row_version bigint not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  constraint cost_center_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint cost_center_id_org_key unique (id, org_id)
);

create unique index cost_center_name_uq
  on cost_center (org_id, lower(name)) where deleted_at is null;

create table finance_entry (
  id                 uuid primary key,
  org_id             uuid not null,
  farm_id            uuid,
  cost_center_id     uuid,
  account_id         uuid,
  kind               finance_kind not null,
  status             finance_status not null default 'open',
  description        text not null,
  amount_cents       bigint not null check (amount_cents > 0),
  due_date           date not null,
  paid_at            timestamptz,
  category           text,
  notes              text,
  device_id          uuid,
  created_by         uuid default app.current_user_id(),
  client_mutation_id uuid not null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz,
  constraint finance_entry_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint finance_entry_center_fk
    foreign key (cost_center_id, org_id) references cost_center (id, org_id),
  constraint finance_entry_account_fk
    foreign key (account_id, org_id) references finance_account (id, org_id),
  constraint finance_entry_dedup_key unique (org_id, client_mutation_id),
  constraint finance_entry_id_org_key unique (id, org_id)
);

create index finance_entry_org_due_idx on finance_entry (org_id, due_date);
create index finance_entry_farm_idx on finance_entry (farm_id, due_date);
create index finance_entry_status_idx on finance_entry (org_id, status);

create trigger finance_entry_change
  after insert or update or delete on finance_entry
  for each row execute function app.log_change();

alter table finance_account enable row level security;
alter table cost_center enable row level security;
alter table finance_entry enable row level security;

create policy finance_account_read on finance_account
  for select using (org_id in (select app.my_org_ids()));

create policy finance_account_write on finance_account
  for all
  using      (org_id in (select app.my_org_ids(array['owner','admin','manager','finance'])))
  with check (org_id in (select app.my_org_ids(array['owner','admin','manager','finance'])));

create policy cost_center_read on cost_center
  for select using (org_id in (select app.my_org_ids()));

create policy cost_center_write on cost_center
  for all
  using      (org_id in (select app.my_org_ids(array['owner','admin','manager','finance'])))
  with check (org_id in (select app.my_org_ids(array['owner','admin','manager','finance'])));

create policy finance_entry_read on finance_entry
  for select using (
    (farm_id is null and org_id in (select app.my_org_ids()))
    or farm_id in (select app.my_farm_ids())
  );

create policy finance_entry_write on finance_entry
  for all
  using (
    (farm_id is null and org_id in (select app.my_org_ids(array['owner','admin','manager','finance'])))
    or farm_id in (select app.my_farm_ids(array['owner','admin','manager','finance']))
  )
  with check (
    (farm_id is null and org_id in (select app.my_org_ids(array['owner','admin','manager','finance'])))
    or farm_id in (select app.my_farm_ids(array['owner','admin','manager','finance']))
  );

grant select, insert, update, delete on finance_account, cost_center, finance_entry to app_client;

commit;
