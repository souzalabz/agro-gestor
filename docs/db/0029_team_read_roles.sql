-- ============================================================================
-- AgroGestor — Migration 0029 (segurança: equipe e perfis por papel)
-- A matriz do docs/04 permite ver equipe apenas para owner/admin/manager.
-- Antes, qualquer membro ativo lia toda a membership e os perfis (e-mails).
-- A própria linha continua visível para o usuário, necessária para RBAC.
-- ============================================================================

begin;

drop policy membership_read on membership;

create policy membership_read on membership
  for select
  using (
    user_id = app.current_user_id()
    or org_id in (select app.my_org_ids(array['owner','admin','manager']))
  );

drop policy app_user_read on app_user;

create policy app_user_read on app_user
  for select
  using (
    id = app.current_user_id()
    or exists (
      select 1
      from membership m
      where m.user_id = app_user.id
        and m.status = 'active'
        and m.deleted_at is null
        and m.org_id in (
          select app.my_org_ids(array['owner','admin','manager'])
        )
    )
  );

commit;
