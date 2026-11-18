-- ============================================================================
-- AgroGestor — Migration 0003
-- Corrige o escopo do change feed: linhas da tabela `farm` só podem ser
-- entregues a membros que têm acesso àquela fazenda (membership_farm).
-- Sem isso, um membro restrito à Fazenda 1 receberia metadados da Fazenda 2
-- no pull de sincronização, mesmo sem acesso pela API.
-- ============================================================================

begin;

drop policy if exists change_log_read on change_log;

create policy change_log_read on change_log
  for select
  using (
    (farm_id is not null and farm_id in (select app.my_farm_ids()))
    or (
      farm_id is null
      and org_id in (select app.my_org_ids())
      and (table_name <> 'farm' or row_id in (select app.my_farm_ids()))
    )
  );

commit;
