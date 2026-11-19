-- ============================================================================
-- AgroGestor — Migration 0012 (R3: margem)
-- Safra no centro de custo para agrupar receita e custo por safra.
-- ============================================================================

begin;

alter table cost_center add column season_label text;

create index cost_center_season_idx
  on cost_center (org_id, season_label) where season_label is not null;

commit;
