-- ============================================================================
-- AgroGestor — Migration 0021 (segurança: papel de proprietário)
-- Impede que admin (ou SQL direto) rebaixe/promova owner sem ser owner.
-- ============================================================================

begin;

create or replace function app.guard_owner_role_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid := app.current_user_id();
  actor_role text;
begin
  if tg_op = 'UPDATE'
     and old.role is distinct from new.role
     and (old.role = 'owner' or new.role = 'owner') then
    if actor is null then
      return new;
    end if;

    select role into actor_role
    from membership
    where user_id = actor
      and org_id = new.org_id
      and status = 'active'
      and deleted_at is null
    limit 1;

    if actor_role is distinct from 'owner' then
      raise exception 'Apenas o proprietário pode alterar o papel de proprietário'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create trigger membership_owner_guard
  before update on membership
  for each row execute function app.guard_owner_role_change();

commit;
