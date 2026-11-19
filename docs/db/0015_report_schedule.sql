-- ============================================================================
-- AgroGestor — Migration 0015 (R4: relatórios agendados)
-- Agenda de geração de relatórios por frequência semanal ou mensal. O
-- aparelho avisa quando vence e o usuário marca como gerado.
-- ============================================================================

begin;

create table report_schedule (
  id                 uuid primary key,
  org_id             uuid not null references organization(id) on delete cascade,
  report_key         text not null,
  frequency          text not null check (frequency in ('weekly','monthly')),
  weekday            integer check (weekday is null or (weekday >= 0 and weekday <= 6)),
  day_of_month       integer check (day_of_month is null or (day_of_month >= 1 and day_of_month <= 28)),
  next_run_at        date not null,
  last_run_at        date,
  active             boolean not null default true,
  notes              text,
  device_id          uuid,
  created_by         uuid default app.current_user_id(),
  client_mutation_id uuid not null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint report_schedule_dedup_key unique (org_id, client_mutation_id),
  constraint report_schedule_id_org_key unique (id, org_id)
);

create index report_schedule_due_idx
  on report_schedule (org_id, active, next_run_at);

create trigger report_schedule_change
  after insert or update or delete on report_schedule
  for each row execute function app.log_change();

alter table report_schedule enable row level security;

create policy report_schedule_read on report_schedule
  for select using (org_id in (select app.my_org_ids()));

create policy report_schedule_write on report_schedule
  for all
  using      (org_id in (select app.my_org_ids(
    array['owner','admin','manager','finance']
  )))
  with check (org_id in (select app.my_org_ids(
    array['owner','admin','manager','finance']
  )));

grant select, insert, update on report_schedule to app_client;

commit;
