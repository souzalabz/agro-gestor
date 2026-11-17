-- ============================================================================
-- AgroGestor — Migration 0001 (R0: fundação)
-- Requisitos: PostgreSQL 15+
-- Aplicação: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f 0001_r0.sql
--
-- Contém: planos, usuários, sessão, organização, fazenda, vínculos, convites,
--         auditoria, RLS, funções de segurança, grants e seed de planos.
--
-- Notas de operação:
--  * A aplicação NUNCA conecta como owner das tabelas.
--  * Cada transação da aplicação executa:
--        set local role app_client;
--        select set_config('app.user_id', '<uuid>', true);
--    Sem app.user_id, todas as políticas negam acesso (fail-closed).
--  * SECURITY DEFINER é usado apenas em funções de leitura de vínculo, para
--    evitar recursão de RLS. Elas têm search_path fixo.
-- ============================================================================

begin;

create schema if not exists app;

-- ----------------------------------------------------------------------------
-- Papéis de banco (idempotente)
-- ----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'app_client') then
    create role app_client nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'app_service') then
    create role app_service nologin bypassrls;
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- Enumerações
-- ----------------------------------------------------------------------------
create type org_status        as enum ('trial','active','past_due','canceled','suspended');
create type membership_role   as enum ('owner','admin','manager','agronomist','field_worker','finance','readonly');
create type membership_status as enum ('invited','active','suspended','removed');
create type invitation_status as enum ('pending','accepted','revoked','expired');

-- ----------------------------------------------------------------------------
-- Controle de migrations
-- ----------------------------------------------------------------------------
create table if not exists app_migration (
  id         text primary key,
  applied_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- Planos comerciais
-- ----------------------------------------------------------------------------
create table plan (
  code             text primary key,
  name             text not null,
  limits           jsonb not null default '{}'::jsonb,
  price_cents      integer not null default 0 check (price_cents >= 0),
  currency         char(3) not null default 'BRL',
  billing_interval text not null default 'month'
                     check (billing_interval in ('month','year')),
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

insert into plan (code, name, limits, price_cents) values
  ('trial', 'Avaliação', '{"farms":1,"users":3,"animals":200,"modules":["core"]}'::jsonb, 0),
  ('essencial', 'Essencial', '{"farms":1,"users":5,"animals":1000,"modules":["core","livestock","crops"]}'::jsonb, 19900),
  ('profissional', 'Profissional', '{"farms":3,"users":15,"animals":10000,"modules":["core","livestock","crops","inventory","finance"]}'::jsonb, 49900)
on conflict (code) do nothing;

-- ----------------------------------------------------------------------------
-- Usuário
-- ----------------------------------------------------------------------------
create table app_user (
  id            uuid primary key,
  email         text not null,
  password_hash text not null,
  full_name     text not null default '',
  phone         text,
  locale        text not null default 'pt-BR',
  avatar_url    text,
  last_seen_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index app_user_email_uq on app_user (lower(email));

-- ----------------------------------------------------------------------------
-- Organização (conta/assinatura)
-- ----------------------------------------------------------------------------
create table organization (
  id            uuid primary key,
  name          text not null,
  slug          text not null,
  plan_code     text not null references plan(code),
  status        org_status not null default 'trial',
  billing_email text,
  trial_ends_at timestamptz,
  settings      jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);

create unique index organization_slug_uq on organization (lower(slug));

-- ----------------------------------------------------------------------------
-- Fazenda
-- ----------------------------------------------------------------------------
create table farm (
  id            uuid primary key,
  org_id        uuid not null references organization(id) on delete cascade,
  name          text not null,
  code          text,
  timezone      text not null default 'America/Sao_Paulo',
  country       char(2) not null default 'BR',
  state         text,
  city          text,
  latitude      numeric(9,6),
  longitude     numeric(9,6),
  total_area_ha numeric(12,2) check (total_area_ha >= 0),
  notes         text,
  row_version   bigint not null default 1,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  constraint farm_id_org_key unique (id, org_id)
);

create unique index farm_org_name_uq on farm (org_id, lower(name)) where deleted_at is null;
create index farm_org_idx on farm (org_id) where deleted_at is null;

-- ----------------------------------------------------------------------------
-- Sessão (token opaco: banco guarda apenas SHA-256)
-- ----------------------------------------------------------------------------
create table session (
  id            uuid primary key,
  user_id       uuid not null references app_user(id) on delete cascade,
  token_hash    text not null unique,
  active_org_id uuid references organization(id) on delete set null,
  user_agent    text,
  ip            inet,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  expires_at    timestamptz not null
);

create index session_user_idx on session (user_id);
create index session_expires_idx on session (expires_at);

-- ----------------------------------------------------------------------------
-- Vínculo usuário ↔ organização
-- ----------------------------------------------------------------------------
create table membership (
  id          uuid primary key,
  org_id      uuid not null references organization(id) on delete cascade,
  user_id     uuid not null references app_user(id) on delete cascade,
  role        membership_role not null,
  status      membership_status not null default 'active',
  invited_by  uuid references app_user(id),
  joined_at   timestamptz,
  row_version bigint not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  constraint membership_org_user_key unique (org_id, user_id),
  constraint membership_id_org_key unique (id, org_id)
);

create index membership_user_idx on membership (user_id) where deleted_at is null;
create index membership_org_idx on membership (org_id, status) where deleted_at is null;

-- Escopo opcional de fazendas (ausência de linhas = todas as fazendas)
create table membership_farm (
  id            uuid primary key,
  org_id        uuid not null,
  membership_id uuid not null,
  farm_id       uuid not null,
  created_at    timestamptz not null default now(),
  constraint membership_farm_membership_fk
    foreign key (membership_id, org_id) references membership (id, org_id) on delete cascade,
  constraint membership_farm_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint membership_farm_key unique (membership_id, farm_id)
);

create index membership_farm_farm_idx on membership_farm (farm_id);

-- ----------------------------------------------------------------------------
-- Convites
-- ----------------------------------------------------------------------------
create table invitation (
  id          uuid primary key,
  org_id      uuid not null references organization(id) on delete cascade,
  email       text not null,
  role        membership_role not null,
  token_hash  text not null unique,
  status      invitation_status not null default 'pending',
  invited_by  uuid not null references app_user(id),
  expires_at  timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references app_user(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint invitation_id_org_key unique (id, org_id)
);

create unique index invitation_pending_uq
  on invitation (org_id, lower(email)) where status = 'pending';

create table invitation_farm (
  id            uuid primary key,
  org_id        uuid not null,
  invitation_id uuid not null,
  farm_id       uuid not null,
  constraint invitation_farm_invitation_fk
    foreign key (invitation_id, org_id) references invitation (id, org_id) on delete cascade,
  constraint invitation_farm_farm_fk
    foreign key (farm_id, org_id) references farm (id, org_id) on delete cascade,
  constraint invitation_farm_key unique (invitation_id, farm_id)
);

-- ----------------------------------------------------------------------------
-- Auditoria (append-only)
-- ----------------------------------------------------------------------------
create table audit_log (
  id            bigint generated always as identity primary key,
  org_id        uuid,
  actor_user_id uuid,
  table_name    text not null,
  row_id        uuid,
  action        char(1) not null check (action in ('I','U','D')),
  before        jsonb,
  after         jsonb,
  occurred_at   timestamptz not null default now()
);

create index audit_log_org_idx on audit_log (org_id, occurred_at desc);

-- ============================================================================
-- Funções
-- ============================================================================

-- Identidade da requisição (fail-closed sem app.user_id)
create or replace function app.current_user_id()
returns uuid
language sql
stable
parallel safe
as $$
  select nullif(current_setting('app.user_id', true), '')::uuid;
$$;

-- updated_at
create or replace function app.touch_updated()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- updated_at + row_version
create or replace function app.touch_versioned()
returns trigger
language plpgsql
as $$
begin
  new.updated_at  := now();
  new.row_version := old.row_version + 1;
  return new;
end;
$$;

-- Organizações do usuário, opcionalmente filtradas por papel
create or replace function app.my_org_ids(p_roles text[] default null)
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m.org_id
  from membership m
  where m.user_id = app.current_user_id()
    and m.status = 'active'
    and m.deleted_at is null
    and (p_roles is null or m.role::text = any (p_roles));
$$;

-- Fazendas acessíveis (respeita membership_farm)
create or replace function app.my_farm_ids(p_roles text[] default null)
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select f.id
  from farm f
  join membership m
    on m.org_id     = f.org_id
   and m.user_id    = app.current_user_id()
   and m.status     = 'active'
   and m.deleted_at is null
  where f.deleted_at is null
    and (p_roles is null or m.role::text = any (p_roles))
    and (
      not exists (select 1 from membership_farm mf where mf.membership_id = m.id)
      or exists (select 1 from membership_farm mf
                  where mf.membership_id = m.id and mf.farm_id = f.id)
    );
$$;

-- Compartilha organização com o usuário? (leitura de perfis da equipe)
create or replace function app.shares_org_with(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from membership me
    join membership other on other.org_id = me.org_id
    where me.user_id = app.current_user_id()
      and me.status = 'active' and me.deleted_at is null
      and other.user_id = p_user
      and other.status <> 'removed'
      and other.deleted_at is null
  );
$$;

-- Impede remover/rebaixar o último owner ativo
create or replace function app.guard_last_owner()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_left integer;
begin
  if old.role <> 'owner' then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  if tg_op = 'UPDATE'
     and new.role = 'owner'
     and new.status = 'active'
     and new.deleted_at is null then
    return new;
  end if;

  select count(*) into v_left
  from membership
  where org_id = old.org_id
    and role = 'owner'
    and status = 'active'
    and deleted_at is null
    and id <> old.id;

  if v_left = 0 then
    raise exception 'A organização precisa de pelo menos um owner ativo'
      using errcode = 'check_violation';
  end if;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

-- Auditoria genérica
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
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end
  );
  return null;
end;
$$;

-- ============================================================================
-- Triggers
-- ============================================================================
create trigger app_user_touch   before update on app_user   for each row execute function app.touch_updated();
create trigger organization_touch before update on organization for each row execute function app.touch_updated();
create trigger farm_touch       before update on farm       for each row execute function app.touch_versioned();
create trigger membership_touch before update on membership for each row execute function app.touch_versioned();
create trigger invitation_touch before update on invitation for each row execute function app.touch_updated();

create trigger organization_audit after insert or update or delete on organization for each row execute function app.audit_row();
create trigger farm_audit         after insert or update or delete on farm         for each row execute function app.audit_row();
create trigger membership_audit   after insert or update or delete on membership   for each row execute function app.audit_row();
create trigger invitation_audit   after insert or update or delete on invitation   for each row execute function app.audit_row();

create trigger membership_guard_owner
  before update or delete on membership
  for each row execute function app.guard_last_owner();

-- ============================================================================
-- Views derivadas
-- ============================================================================
create view v_org_usage with (security_invoker = true) as
select
  o.id as org_id,
  (select count(*) from farm f
     where f.org_id = o.id and f.deleted_at is null) as farms,
  (select count(*) from membership m
     where m.org_id = o.id and m.status = 'active' and m.deleted_at is null) as members
from organization o;

-- ============================================================================
-- Row Level Security
-- ============================================================================
alter table plan            enable row level security;
alter table app_user        enable row level security;
alter table organization    enable row level security;
alter table farm            enable row level security;
alter table session         enable row level security;
alter table membership      enable row level security;
alter table membership_farm enable row level security;
alter table invitation      enable row level security;
alter table invitation_farm enable row level security;
alter table audit_log       enable row level security;
alter table app_migration   enable row level security;

-- Planos: catálogo público para usuários autenticados
create policy plan_read on plan
  for select using (is_active);

-- Usuários: próprio perfil ou colegas de organização
create policy app_user_read on app_user
  for select using (id = app.current_user_id() or app.shares_org_with(id));

create policy app_user_update_self on app_user
  for update
  using      (id = app.current_user_id())
  with check (id = app.current_user_id());

-- Sessão: cada usuário vê apenas as próprias
create policy session_read on session
  for select using (user_id = app.current_user_id());

create policy session_update on session
  for update
  using      (user_id = app.current_user_id())
  with check (user_id = app.current_user_id());

-- Organização
create policy organization_read on organization
  for select using (id in (select app.my_org_ids()));

create policy organization_write on organization
  for all
  using      (id in (select app.my_org_ids(array['owner','admin'])))
  with check (id in (select app.my_org_ids(array['owner','admin'])));

-- Fazenda: leitura por escopo de fazenda; escrita por papel na organização
create policy farm_read on farm
  for select using (id in (select app.my_farm_ids()));

create policy farm_write on farm
  for all
  using      (org_id in (select app.my_org_ids(array['owner','admin'])))
  with check (org_id in (select app.my_org_ids(array['owner','admin'])));

-- Membership
create policy membership_read on membership
  for select using (org_id in (select app.my_org_ids()));

create policy membership_write on membership
  for all
  using      (org_id in (select app.my_org_ids(array['owner','admin'])))
  with check (org_id in (select app.my_org_ids(array['owner','admin'])));

-- Sair da organização (owner não pode sair sozinho; trigger valida o último)
create policy membership_leave on membership
  for delete
  using (user_id = app.current_user_id() and role <> 'owner');

-- Escopo por fazenda
create policy membership_farm_read on membership_farm
  for select using (org_id in (select app.my_org_ids()));

create policy membership_farm_write on membership_farm
  for all
  using      (org_id in (select app.my_org_ids(array['owner','admin'])))
  with check (org_id in (select app.my_org_ids(array['owner','admin'])));

-- Convites
create policy invitation_read on invitation
  for select using (org_id in (select app.my_org_ids(array['owner','admin'])));

create policy invitation_write on invitation
  for all
  using      (org_id in (select app.my_org_ids(array['owner','admin'])))
  with check (org_id in (select app.my_org_ids(array['owner','admin'])));

create policy invitation_farm_read on invitation_farm
  for select using (org_id in (select app.my_org_ids(array['owner','admin'])));

create policy invitation_farm_write on invitation_farm
  for all
  using      (org_id in (select app.my_org_ids(array['owner','admin'])))
  with check (org_id in (select app.my_org_ids(array['owner','admin'])));

-- Auditoria: apenas owner/admin
create policy audit_log_read on audit_log
  for select using (org_id in (select app.my_org_ids(array['owner','admin'])));

-- app_migration: RLS habilitada e nenhuma policy => somente app_service

-- ============================================================================
-- Grants
-- ============================================================================
grant usage on schema public, app to app_client, app_service;

grant select, insert, update, delete on all tables in schema public to app_client;
grant usage, select on all sequences in schema public to app_client;

grant all on all tables in schema public to app_service;
grant all on all sequences in schema public to app_service;

grant execute on all functions in schema app to app_client, app_service;
revoke execute on all functions in schema app from public;

-- RLS não cobre TRUNCATE
revoke truncate on all tables in schema public from app_client, app_service;

-- Tabelas futuras (migrations R1+)
alter default privileges in schema public
  grant select, insert, update, delete on tables to app_client;
alter default privileges in schema public
  grant usage, select on sequences to app_client;

commit;
