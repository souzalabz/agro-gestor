-- ============================================================================
-- AgroGestor — Migration 0025 (segurança: segredos fora do change feed)
-- O change feed nunca deve carregar hash de token de convite, mesmo que a
-- policy de leitura permita o papel. Defesa em profundidade contra vazamento
-- de credencial de convite via IndexedDB.
-- ============================================================================

begin;

create or replace function app.log_change()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  rec    jsonb;
  v_org  uuid;
  v_farm uuid;
begin
  rec := to_jsonb(case when tg_op = 'DELETE' then old else new end);

  -- Nunca replica segredos de autenticação/convite no change feed.
  rec := rec - 'token_hash' - 'password_hash';

  v_org := coalesce(
    nullif(rec->>'org_id', '')::uuid,
    case when tg_table_name = 'organization' then (rec->>'id')::uuid end
  );
  if v_org is null then
    return null;
  end if;

  v_farm := nullif(rec->>'farm_id', '')::uuid;

  insert into change_log (org_id, farm_id, table_name, row_id, op, row_data, changed_by)
  values (
    v_org,
    v_farm,
    tg_table_name,
    (rec->>'id')::uuid,
    left(tg_op, 1),
    case when tg_op = 'DELETE' then null else rec end,
    app.current_user_id()
  );
  return null;
end;
$$;

commit;
