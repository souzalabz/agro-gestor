-- ============================================================================
-- AgroGestor — Migration 0028 (segurança: convite não cria proprietário)
-- A aplicação nunca oferece "owner" no convite, mas o banco precisava da mesma
-- regra. O papel de proprietário só pode ser concedido por UPDATE de um owner
-- (guard_owner_role_change), nunca por aceite de convite.
-- ============================================================================

begin;

alter table invitation
  add constraint invitation_role_not_owner
  check (role <> 'owner') not valid;

commit;
