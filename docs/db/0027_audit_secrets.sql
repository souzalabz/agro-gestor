-- ============================================================================
-- AgroGestor — Migration 0027 (segurança: segredos fora da auditoria)
-- O audit_log guardava a linha inteira de invitation, incluindo token_hash.
-- Remove hashes de token/senha do before/after, como já feito no change_log.
-- ============================================================================

begin;

create or replace function app.audit_row()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  rec   jsonb;
  v_org uuid;
begin
  rec := to_jsonb(case when tg_op = 'DELETE' then old else new end);

  v_org := coalesce(
    nullif(rec->>'org_id', '')::uuid,
    case when tg_table_name = 'organization' then (rec->>'id')::uuid end
  );

  insert into audit_log (org_id, actor_user_id, table_name, row_id, action, before, after)
  values (
    v_org,
    app.current_user_id(),
    tg_table_name,
    (rec->>'id')::uuid,
    left(tg_op, 1),
    case when tg_op <> 'INSERT'
      then to_jsonb(old) - 'token_hash' - 'password_hash' end,
    case when tg_op <> 'DELETE'
      then to_jsonb(new) - 'token_hash' - 'password_hash' end
  );
  return null;
end;
$$;

-- Limpa segredos que já tenham sido gravados antes desta migration.
update audit_log
   set before = before - 'token_hash' - 'password_hash',
       after  = after  - 'token_hash' - 'password_hash'
 where before ? 'token_hash' or before ? 'password_hash'
    or after  ? 'token_hash' or after  ? 'password_hash';

update change_log
   set row_data = row_data - 'token_hash' - 'password_hash'
 where row_data ? 'token_hash' or row_data ? 'password_hash';

commit;
