-- ============================================================================
-- AgroGestor — Migration 0018 (R5: onboarding guiado)
-- Marca quando a organização concluiu a configuração inicial.
-- ============================================================================

begin;

alter table organization add column onboarding_completed_at timestamptz;

commit;
