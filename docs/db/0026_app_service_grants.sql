-- ============================================================================
-- AgroGestor — Migration 0026 (segurança: grants do app_service)
-- As migrations 0004+ criam tabelas/sequences novas e concedem apenas a
-- app_client. O runtime usa app_service para login/sessão/admin e precisa de
-- DML nessas tabelas. Os grants abaixo são aditivos e não ampliam RLS.
-- ============================================================================

begin;

grant select, insert, update, delete on all tables in schema public to app_service;
grant usage, select on all sequences in schema public to app_service;
grant execute on all functions in schema app to app_service;

alter default privileges in schema public
  grant select, insert, update, delete on tables to app_service;
alter default privileges in schema public
  grant usage, select on sequences to app_service;
alter default privileges in schema app
  grant execute on functions to app_service;

commit;
