-- ============================================================================
-- AgroGestor — Migration 0022 (segurança: colunas e RLS por papel)
-- 1) app_client não lê password_hash/is_platform_admin de colegas.
-- 2) Financeiro e custos ficam restritos aos papéis da matriz do docs/04.
-- 3) Centro de custo respeita o escopo de fazenda também na leitura.
-- ============================================================================

begin;

revoke select on app_user from app_client;
grant select (id, email, full_name) on app_user to app_client;

create policy finance_account_read_roles on finance_account
  as restrictive for select
  using (org_id in (select app.my_org_ids(
    array['owner','admin','manager','finance','readonly']
  )));

create policy finance_entry_read_roles on finance_entry
  as restrictive for select
  using (org_id in (select app.my_org_ids(
    array['owner','admin','manager','finance','readonly']
  )));

create policy cost_center_read_scope on cost_center
  as restrictive for select
  using (
    org_id in (select app.my_org_ids(
      array['owner','admin','manager','finance','readonly']
    ))
    and (farm_id is null or farm_id in (select app.my_farm_ids(
      array['owner','admin','manager','finance','readonly']
    )))
    and (field_id is null or field_id in (
      select f.id from field f
      where f.farm_id in (select app.my_farm_ids(
        array['owner','admin','manager','finance','readonly']
      ))
    ))
    and (lot_id is null or lot_id in (
      select l.id from lot l
      where l.farm_id in (select app.my_farm_ids(
        array['owner','admin','manager','finance','readonly']
      ))
    ))
  );

create policy bank_transaction_read_roles on bank_transaction
  as restrictive for select
  using (org_id in (select app.my_org_ids(
    array['owner','admin','manager','finance','readonly']
  )));

create policy carcass_yield_read_roles on carcass_yield
  as restrictive for select
  using (org_id in (select app.my_org_ids(
    array['owner','admin','manager','finance','readonly']
  )));

create policy report_schedule_read_roles on report_schedule
  as restrictive for select
  using (org_id in (select app.my_org_ids(
    array['owner','admin','manager','finance','readonly']
  )));

create policy change_log_read_roles on change_log
  as restrictive for select
  using (
    (
      table_name not in (
        'finance_account','cost_center','finance_entry','bank_transaction',
        'carcass_yield','report_schedule'
      )
      or org_id in (select app.my_org_ids(
        array['owner','admin','manager','finance','readonly']
      ))
    )
    and (
      table_name <> 'invitation'
      or org_id in (select app.my_org_ids(array['owner','admin']))
    )
  );

commit;
