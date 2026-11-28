# Usar Supabase como banco do AgroGestor

> **Decisão deste projeto:** o Supabase entra **apenas como PostgreSQL**.
> Não instale `@supabase/supabase-js` nem `@supabase/ssr`, não crie
> `utils/supabase/*` do quickstart e não use Supabase Auth/PostgREST. A conexão
> é feita por `pg` + `DATABASE_URL`; a autenticação é a sessão opaca própria do
> AgroGestor.
>
> A URL `https://<ref>.supabase.co` e a publishable key são para a API/Auth do
> Supabase, **não** são a conexão do banco. Para o Postgres você precisa da
> connection string em **Project Settings → Database → Connection string**.

Guia específico para hospedar o PostgreSQL no Supabase e conectar a aplicação na
Vercel. Complementa [`17-vercel-github.md`](17-vercel-github.md).

> **Importante:** o projeto usa autenticação própria (sessão opaca) e RLS
> próprio. Não use Supabase Auth, `anon` ou `authenticated` para as tabelas do
> AgroGestor. O Supabase entra apenas como PostgreSQL gerenciado.

## 1. Pré-requisitos

- Projeto Supabase criado (recomendado: região **São Paulo**).
- Senha forte do usuário `postgres` guardada no gerenciador de senhas.
- Repositório no GitHub e projeto na Vercel (veja o guia 17).
- Node 22 na máquina de migração.

## 2. Entender as conexões do Supabase

O Supabase oferece três caminhos:

| Uso | Conexão | Porta | Usuário |
|---|---|---|---|
| Migrations/import | Session pooler ou direta | 5432 | `postgres.<ref>` ou `postgres` |
| App na Vercel | Transaction pooler | 6543 | `agro_app.<ref>` |
| Debug/psql | Session pooler | 5432 | `agro_app.<ref>` ou `postgres.<ref>` |

No **shared pooler**, o usuário tem o formato `<role>.<project-ref>`. O banco
padrão do Supabase se chama `postgres`.

Pegue as strings em **Dashboard → Connect**:

- copie a **Session pooler** para migrations;
- copie a **Transaction pooler** para a Vercel;
- troque o usuário para `agro_app.<ref>` na string do app.

## 3. Verificar permissões do Supabase

Conecte com a string de sessão como `postgres` e rode:

```bash
DATABASE_URL='postgres://postgres.<ref>:SENHA@aws-0-...pooler.supabase.com:5432/postgres?sslmode=require' \
  npm run db:doctor
```

O `db:doctor` mostra `rolsuper`, `rolbypassrls` e `rolcreaterole`. O projeto
precisa que o papel de bootstrap consiga criar `app_client` e `app_service` com
`BYPASSRLS`.

Faça um teste seguro no SQL Editor, como `postgres`:

```sql
create role app_service_probe nologin bypassrls;
drop role app_service_probe;
```

Se esse teste falhar, **pare**. Não remova RLS para “fazer funcionar”; nesse caso
use a VPS (guia 16) ou abra suporte no Supabase.

## 4. Aplicar migrations

Use a conexão de **sessão** e o usuário `postgres` (não o `agro_app`):

```bash
DATABASE_URL='postgres://postgres.<ref>:SENHA@aws-0-...pooler.supabase.com:5432/postgres?sslmode=require' \
  npm run db:migrate

DATABASE_URL='...' npm run db:check
```

As migrations criam:

- schema `app`, tabelas e policies;
- `app_client` (NOLOGIN, sujeito a RLS);
- `app_service` (NOLOGIN, `BYPASSRLS`);
- grants e change feed.

Se o Supabase já tiver tabelas em `public`, as migrations não removem nada; elas
criam as tabelas do AgroGestor. Não rode `db:seed` em produção.

### 4.1 Fechar a API automática do Supabase

O Supabase expõe o schema `public` via PostgREST para os papéis `anon` e
`authenticated`. O AgroGestor não usa essa API; ele fala Postgres direto. Para
reduzir superfície, rode como `postgres`:

```sql
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated;
revoke all on all tables in schema app from anon, authenticated;
revoke all on all functions in schema app from anon, authenticated;

alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated;
```

As tabelas já têm RLS e as policies são para `app_client`; isso é defesa em
profundidade caso alguém use a URL/anon key do Supabase por engano.

## 5. Criar o usuário de runtime

No **SQL Editor** do Supabase, conectado como `postgres`:

```sql
create role agro_app login password 'SENHA_FORTE_DO_APP'
  in role app_client, app_service;

alter role agro_app set role = app_service;
grant connect on database postgres to agro_app;
```

Por que `app_service` como papel padrão? O código atual faz consultas de
sessão/login fora de `asUser()`; `asUser()` troca para `app_client` nas consultas
de tenant. A separação completa está registrada como risco residual em
[`../SECURITY.md`](../SECURITY.md).

Teste a conexão de sessão:

```bash
DATABASE_URL='postgres://agro_app.<ref>:SENHA_FORTE_DO_APP@aws-0-...pooler.supabase.com:5432/postgres?sslmode=require' \
  npm run db:doctor
```

Esperado: `sessão: agro_app`, `papel: app_service`, SSL sim, migrations
aplicadas e RLS habilitada.

## 6. Importar os dados atuais (opcional)

Na máquina com o PGlite, com dev/start parados:

```bash
npm run db:export
npm run db:verify-dump
```

Depois, com a conexão de **sessão** como `postgres`:

```bash
DATABASE_URL='postgres://postgres.<ref>:SENHA@aws-0-...pooler.supabase.com:5432/postgres?sslmode=require' \
  npm run db:import -- --file=tmp/agrogestor-data.sql
```

Se você mantém `DATABASE_URL` como `agro_app` (runtime) e não quer trocar a
variável para migrations, use `DATABASE_URL_MIGRATOR`:

```ini
DATABASE_URL_MIGRATOR=postgres://postgres.<ref>:SENHA@aws-0-...pooler.supabase.com:5432/postgres?uselibpqcompat=true&sslmode=require
```

`npm run db:migrate` dá prioridade a `DATABASE_URL_MIGRATOR`.

> **TLS:** o `pg` 8.23 trata `sslmode=require` como `verify-full` e o pooler do
> Supabase usa CA própria, o que gera `self-signed certificate in certificate
> chain`. Para teste, use `?uselibpqcompat=true&sslmode=require` (criptografa sem
> validar a CA) ou baixe a CA em **Database Settings → SSL Configuration** e
> configure `DATABASE_CA_CERT_BASE64`/`DATABASE_SSL=verify-full`.

O import:

- trunca as tabelas de dados (não `app_migration`);
- desliga triggers durante a carga;
- repõe sequences;
- confere contagens, órfãos e RLS.

Ele avisa se contas demo forem importadas. Se o destino já tiver organizações,
use `--truncate` somente se realmente for sobrescrever.

## 7. Configurar a Vercel

Variáveis de ambiente do projeto (Production e Preview):

```ini
DATABASE_URL=postgres://agro_app.<ref>:SENHA_FORTE_DO_APP@aws-0-...pooler.supabase.com:6543/postgres?sslmode=verify-full
DATABASE_SSL=verify-full
DATABASE_POOL_MAX=2
APP_URL=https://SEU-PROJETO.vercel.app
```

Notas:

- Use a porta **6543** (transaction pooler) no runtime da Vercel.
- O usuário é `agro_app.<ref>`, não `agro_app`.
- O certificado do Supabase é de CA pública; não precisa de
  `DATABASE_CA_CERT_BASE64` no caso normal.
- Se aparecer erro de certificado, use `sslmode=require` temporariamente e
  investigue a cadeia; não desligue TLS.
- Não use o usuário `postgres` na Vercel.
- Não defina `PGLITE_DIR`; o runtime não usa PGlite.

Migrations e import **não** rodam no build da Vercel. Execute-os antes, pela
máquina local ou por um job separado com a conexão de sessão.

## 8. Pooler e `SET LOCAL`

O projeto usa `SET LOCAL`/`set_config(..., true)` dentro de transação. O
Supavisor em modo transaction suporta comandos transaction-scoped (`SET LOCAL`,
`SET TRANSACTION`). Por isso `asUser()` funciona no pooler.

Evite recursos de sessão no runtime: `SET` permanente, `LISTEN`, advisory locks
de sessão, prepared statements nomeados e cursores `WITH HOLD`. O código atual
não usa esses recursos.

## 9. Limites e cuidados do Supabase

- **Free tier pausa** projetos por inatividade. Para teste, ok; para produção,
  use plano pago.
- **Conexões**: use o transaction pooler e `DATABASE_POOL_MAX=2` na Vercel.
- **Backups/PITR**: confira o plano. Free tier não tem PITR.
- **RLS**: o `app_service` tem `BYPASSRLS` por design de compatibilidade; o
  isolamento de tenant nas consultas da aplicação vem de `asUser()`/`app_client`.
- **Auth**: não habilite Supabase Auth para as tabelas do AgroGestor; a sessão é
  própria.
- **Extensões**: o schema não depende de extensões além do padrão.
- **Senhas**: use senhas diferentes para `postgres`, `agro_app` e
  `agro_migrator` (se criar).

## 10. Limpeza de contas demo

Se você importou o banco de desenvolvimento, remova o acesso de teste antes de
abrir ao público:

```sql
select id, email, is_platform_admin from app_user order by email;

update app_user set is_platform_admin = false
 where email = 'demo@agrogestor.app';

-- promova apenas a conta real:
update app_user set is_platform_admin = true
 where email = 'seu@dominio.com.br';
```

Troque as senhas das contas mantidas pelo app (`/configuracoes`) e remova as que
não devem existir. Sessões do PGlite não são migradas.

## 11. Diagnóstico

Se `db:doctor` mostrar `Migrations aplicadas: 0` mas existirem tabelas de
`0001`/`0002`, o schema foi criado sem registrar o runner. Faça baseline
**somente** se as tabelas de R0/R1 estiverem completas:

```sql
insert into app_migration (id)
values ('0001_r0.sql'), ('0002_r1.sql')
on conflict do nothing;
```

Depois rode `DATABASE_URL_MIGRATOR=... npm run db:migrate` para aplicar
`0003`–`0029`. Se o schema estiver parcial ou inconsistente, o mais seguro é
recriar o banco de teste vazio e rodar as migrations desde `0001`.

| Sintoma | Causa provável | Ação |
|---|---|---|
| `password authentication failed` | usuário sem `.<ref>` ou senha | use `role.<project-ref>` no pooler |
| `Tenant or user not found` | formato do usuário no Supavisor | confira `<role>.<project-ref>` |
| `prepared statement already exists` | pooler transaction + prepared nomeado | use queries simples/`pg` sem nomear; reinicie conexões |
| `role "app_service" does not exist` | migrations não rodaram | rode `db:migrate` como `postgres` |
| `must be superuser to create ... bypassrls` | plano/provedor restringe | não contorne; use VPS ou suporte |
| `too many connections` | pool por função | `DATABASE_POOL_MAX=2`, pooler 6543 |
| `self signed certificate` | TLS incompleto | `sslmode=verify-full`; investigue CA |
| Convite com URL errada | `APP_URL` desatualizada | corrija e redeploy |

## 12. Ordem recomendada

1. Criar projeto Supabase e guardar a senha.
2. Rodar `db:doctor` com a conexão de sessão como `postgres`.
3. Rodar `db:migrate`.
4. Criar `agro_app`.
5. Importar dados (se houver).
6. Configurar a Vercel com a conexão de transação `agro_app.<ref>`.
7. Deploy; testar login, painel, sync e convite.
8. Limpar contas demo e configurar backup/PITR.
