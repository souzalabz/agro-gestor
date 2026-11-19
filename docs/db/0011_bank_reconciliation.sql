-- ============================================================================
-- AgroGestor — Migration 0011 (R3: conciliação bancária)
-- Lançamentos importados do extrato OFX, conciliados com títulos em aberto.
-- ============================================================================

begin;

create type bank_transaction_status as enum ('pending', 'matched', 'ignored');

create table bank_transaction (
  id                 uuid primary key,
  org_id             uuid not null,
  account_id         uuid not null,
  posted_at          date not null,
  amount_cents       bigint not null check (amount_cents <> 0),
  memo               text,
  fitid              text not null,
  status             bank_transaction_status not null default 'pending',
  finance_entry_id   uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint bank_transaction_account_fk
    foreign key (account_id, org_id) references finance_account (id, org_id),
  constraint bank_transaction_entry_fk
    foreign key (finance_entry_id, org_id) references finance_entry (id, org_id),
  constraint bank_transaction_dedup_key unique (org_id, account_id, fitid)
);

create index bank_transaction_account_idx
  on bank_transaction (account_id, posted_at desc);
create index bank_transaction_status_idx
  on bank_transaction (org_id, status);

create trigger bank_transaction_change
  after insert or update or delete on bank_transaction
  for each row execute function app.log_change();

alter table bank_transaction enable row level security;

create policy bank_transaction_read on bank_transaction
  for select using (org_id in (select app.my_org_ids()));

create policy bank_transaction_write on bank_transaction
  for all
  using      (org_id in (select app.my_org_ids(
    array['owner','admin','manager','finance']
  )))
  with check (org_id in (select app.my_org_ids(
    array['owner','admin','manager','finance']
  )));

grant select, insert, update, delete on bank_transaction to app_client;

commit;
