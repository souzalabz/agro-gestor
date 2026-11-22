-- ============================================================================
-- AgroGestor — Migration 0023 (segurança: faturas)
-- Dados de cobrança ficam restritos a proprietário e administrador.
-- ============================================================================

begin;

create policy billing_invoice_read_roles on billing_invoice
  as restrictive for select
  using (org_id in (select app.my_org_ids(array['owner','admin'])));

commit;
