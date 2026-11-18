-- ============================================================================
-- AgroGestor — Migration 0008 (R3: change feed do financeiro)
-- Contas e centros de custo passam a alimentar o change_log, para chegar aos
-- aparelhos por pull. Também recupera linhas criadas antes deste ajuste.
-- ============================================================================

begin;

create trigger finance_account_change
  after insert or update or delete on finance_account
  for each row execute function app.log_change();

create trigger cost_center_change
  after insert or update or delete on cost_center
  for each row execute function app.log_change();

insert into change_log (org_id, farm_id, table_name, row_id, op, row_data, changed_by)
select a.org_id, null, 'finance_account', a.id, 'I', to_jsonb(a), null
from finance_account a
where not exists (
  select 1 from change_log c
  where c.table_name = 'finance_account' and c.row_id = a.id
);

insert into change_log (org_id, farm_id, table_name, row_id, op, row_data, changed_by)
select c.org_id, c.farm_id, 'cost_center', c.id, 'I', to_jsonb(c), null
from cost_center c
where not exists (
  select 1 from change_log l
  where l.table_name = 'cost_center' and l.row_id = c.id
);

commit;
