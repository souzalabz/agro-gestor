-- ============================================================================
-- AgroGestor — Migration 0016 (R5: cobrança manual)
-- Faturas da assinatura, emitidas e baixadas manualmente antes do gateway.
-- ============================================================================

begin;

create table billing_invoice (
  id             uuid primary key,
  org_id         uuid not null references organization(id) on delete cascade,
  plan_code      text not null references plan(code),
  amount_cents   bigint not null check (amount_cents >= 0),
  currency       char(3) not null default 'BRL',
  period_start   date not null,
  period_end     date not null,
  due_date       date not null,
  status         text not null default 'open'
                   check (status in ('open','paid','void')),
  paid_at        timestamptz,
  method         text not null default 'manual'
                   check (method in ('manual','pix','boleto','card')),
  notes          text,
  created_by     uuid,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint billing_invoice_period_key unique (org_id, period_start, plan_code)
);

create index billing_invoice_org_idx
  on billing_invoice (org_id, created_at desc);

alter table billing_invoice enable row level security;

create policy billing_invoice_read on billing_invoice
  for select using (org_id in (select app.my_org_ids()));

create policy billing_invoice_write on billing_invoice
  for all
  using      (org_id in (select app.my_org_ids(array['owner','admin'])))
  with check (org_id in (select app.my_org_ids(array['owner','admin'])));

grant select, insert, update on billing_invoice to app_client;

commit;
