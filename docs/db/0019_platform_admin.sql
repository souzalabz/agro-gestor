-- ============================================================================
-- AgroGestor — Migration 0019 (R5: admin interno)
-- Marca usuários da equipe AgroGestor com acesso ao painel cross-organization.
-- ============================================================================

begin;

alter table app_user
  add column is_platform_admin boolean not null default false;

create index app_user_platform_admin_idx
  on app_user (is_platform_admin) where is_platform_admin;

commit;
