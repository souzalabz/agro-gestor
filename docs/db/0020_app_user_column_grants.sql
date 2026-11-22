-- ============================================================================
-- AgroGestor — Migration 0020 (segurança: privilégios de app_user)
-- app_client só pode atualizar nome e telefone do próprio perfil. A flag de
-- admin de plataforma deixa de ser alterável pela conexão da aplicação.
-- ============================================================================

begin;

revoke update on app_user from app_client;
grant update (full_name, phone) on app_user to app_client;

commit;
