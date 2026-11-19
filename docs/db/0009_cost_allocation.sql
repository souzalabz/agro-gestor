-- ============================================================================
-- AgroGestor — Migration 0009 (R3: alocação de custo)
-- Centro de custo passa a apontar para talhão e/ou lote, permitindo custo/ha
-- e custo/@ sem rateio arbitrário. Também limita a escrita ao escopo de fazenda.
-- ============================================================================

begin;

alter table cost_center add column field_id uuid;
alter table cost_center add column lot_id uuid;

alter table cost_center
  add constraint cost_center_field_fk
    foreign key (field_id, org_id) references field (id, org_id),
  add constraint cost_center_lot_fk
    foreign key (lot_id, org_id) references lot (id, org_id);

create index cost_center_field_idx
  on cost_center (field_id) where field_id is not null;
create index cost_center_lot_idx
  on cost_center (lot_id) where lot_id is not null;

create policy cost_center_insert_scope on cost_center
  as restrictive for insert
  with check (
    (farm_id is null or farm_id in (select app.my_farm_ids(
      array['owner','admin','manager','finance']
    )))
    and (field_id is null or field_id in (
      select f.id from field f
      where f.farm_id in (select app.my_farm_ids(
        array['owner','admin','manager','finance']
      ))
    ))
    and (lot_id is null or lot_id in (
      select l.id from lot l
      where l.farm_id in (select app.my_farm_ids(
        array['owner','admin','manager','finance']
      ))
    ))
  );

create policy cost_center_update_scope on cost_center
  as restrictive for update
  using (
    (farm_id is null or farm_id in (select app.my_farm_ids(
      array['owner','admin','manager','finance']
    )))
    and (field_id is null or field_id in (
      select f.id from field f
      where f.farm_id in (select app.my_farm_ids(
        array['owner','admin','manager','finance']
      ))
    ))
    and (lot_id is null or lot_id in (
      select l.id from lot l
      where l.farm_id in (select app.my_farm_ids(
        array['owner','admin','manager','finance']
      ))
    ))
  )
  with check (
    (farm_id is null or farm_id in (select app.my_farm_ids(
      array['owner','admin','manager','finance']
    )))
    and (field_id is null or field_id in (
      select f.id from field f
      where f.farm_id in (select app.my_farm_ids(
        array['owner','admin','manager','finance']
      ))
    ))
    and (lot_id is null or lot_id in (
      select l.id from lot l
      where l.farm_id in (select app.my_farm_ids(
        array['owner','admin','manager','finance']
      ))
    ))
  );

create policy cost_center_delete_scope on cost_center
  as restrictive for delete
  using (
    (farm_id is null or farm_id in (select app.my_farm_ids(
      array['owner','admin','manager','finance']
    )))
    and (field_id is null or field_id in (
      select f.id from field f
      where f.farm_id in (select app.my_farm_ids(
        array['owner','admin','manager','finance']
      ))
    ))
    and (lot_id is null or lot_id in (
      select l.id from lot l
      where l.farm_id in (select app.my_farm_ids(
        array['owner','admin','manager','finance']
      ))
    ))
  );

commit;
