-- ============================================================================
-- AgroGestor — Migration 0024 (segurança: equipe no change feed)
-- Membros e escopos de fazenda não chegam a papéis sem acesso à equipe.
-- ============================================================================

begin;

create policy change_log_team_roles on change_log
  as restrictive for select
  using (
    table_name not in ('membership','membership_farm')
    or org_id in (select app.my_org_ids(array['owner','admin','manager']))
  );

commit;
