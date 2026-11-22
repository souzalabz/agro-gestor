# Migrar o banco para PostgreSQL na sua VPS

Runbook para sair do PGlite (desenvolvimento) e operar o AgroGestor com
PostgreSQL na própria VPS, incluindo a migração dos dados atuais.

> **Topologia recomendada:** aplicação e PostgreSQL na **mesma VPS**, com o
> banco escutando apenas em `127.0.0.1`. Isso evita expor a porta 5432 e elimina
> a necessidade de TLS no caminho app → banco. Se a aplicação ficar fora da VPS,
> use o cenário B no fim deste documento.

## 1. Antes de começar

- Faça backup do diretório `.pglite/` (ele é ignorado pelo git).
- Pare `npm run dev`/`npm start`: o PGlite aceita **uma única conexão**.
- Separe uma janela sem uso. A exportação e a importação não devem rodar com
  gente cadastrando dados.
- Tenha em mãos: domínio da aplicação, usuário SSH da VPS e uma senha forte.

## 2. Preparar a VPS (Ubuntu/Debian)

```bash
sudo apt update && sudo apt upgrade -y
sudo timedatectl set-timezone America/Sao_Paulo

sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

**Não abra a porta 5432.** No cenário A o banco só aceita conexão local.

## 3. Instalar PostgreSQL

Ubuntu 24.04 já traz PostgreSQL 16, que atende ao projeto. Para usar a versão
mais recente (recomendado: 17), instale pelo repositório oficial:

```bash
sudo apt install -y curl ca-certificates
sudo install -d /usr/share/postgresql-common/pgdg
sudo curl -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc \
  https://www.postgresql.org/media/keys/ACCC4CF8.asc
echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] \
  https://apt.postgresql.org/pub/repos/apt $(. /etc/os-release && echo $VERSION_CODENAME)-pgdg main" \
  | sudo tee /etc/apt/sources.list.d/pgdg.list
sudo apt update
sudo apt install -y postgresql-17 postgresql-client-17
```

Confirme:

```bash
sudo systemctl status postgresql
sudo -u postgres psql -c "select version();"
```

## 4. Criar banco e papéis

Entre como `postgres`:

```bash
sudo -u postgres psql
```

Crie os papéis de banco e o papel de migração. `app_service` precisa de
`BYPASSRLS`, atributo que só `postgres` (superuser) pode conceder; por isso ele é
criado aqui, antes das migrations. As migrations detectam que os papéis já
existem e apenas aplicam os grants:

```sql
create role app_client nologin;
create role app_service nologin bypassrls;

create role agro_migrator login password 'TROQUE_ESTA_SENHA' createrole;
create database agrogestor
  owner agro_migrator
  encoding 'UTF8'
  template template0;

revoke connect on database agrogestor from public;
grant connect on database agrogestor to agro_migrator;
\q
```

> Se `app_client`/`app_service` já existirem no cluster, pule as duas primeiras
> linhas. Não rode as migrations como `agro_migrator` sem esses papéis: o
> `CREATE ROLE ... BYPASSRLS` falharia por falta de superuser.

Aplique as migrations **como `agro_migrator`** (na VPS ou da sua máquina com
acesso ao banco):

```bash
cd /opt/agrogestor   # ou a pasta do projeto na VPS
DATABASE_URL='postgres://agro_migrator:TROQUE_ESTA_SENHA@127.0.0.1:5432/agrogestor?sslmode=disable' \
  npm run db:migrate
```

As migrations aplicam os grants e as policies para `app_client` (NOLOGIN,
sujeito a RLS) e `app_service` (NOLOGIN, `BYPASSRLS`, usado pelas rotinas de
serviço).

Agora crie o papel de runtime. O código atual executa consultas de sessão/login
fora de `asUser()`; por isso o runtime entra como `app_service` e `asUser()`
troca para `app_client` nas consultas de tenant:

```bash
sudo -u postgres psql -d agrogestor
```

```sql
create role agro_app login password 'OUTRA_SENHA_FORTE'
  in role app_client, app_service;
alter role agro_app set role = app_service;
grant connect on database agrogestor to agro_app;
```

> **Transparência:** esse é o modo de compatibilidade com o código atual. A
> separação completa (runtime sem `BYPASSRLS`, `asService()` explícito e
> `FORCE ROW LEVEL SECURITY`) está registrada como risco residual em
> [`../SECURITY.md`](../SECURITY.md). Em VPS de um único tenant o risco é menor;
> antes de multi-tenant em escala, faça essa evolução.

Se a senha tiver `@`, `:`, `/`, `#` ou `%`, codifique na URL (`%40`, `%3A`,
`%2F`, `%23`, `%25`) ou use os parâmetros `PG*` do ambiente.

Depois de ajustar o `pg_hba.conf` (próxima seção), teste a conexão:

```bash
PGPASSWORD='OUTRA_SENHA_FORTE' psql \
  "host=127.0.0.1 dbname=agrogestor user=agro_app sslmode=disable" \
  -c "select session_user, current_user, current_database();"
```

Esperado: `session_user = agro_app` e `current_user = app_service` (papel padrão
do runtime). O `asUser()` troca para `app_client` dentro da transação.

## 5. Configurar autenticação e rede

No cenário A, mantenha o PostgreSQL escutando só local:

`/etc/postgresql/17/main/postgresql.conf`:

```conf
listen_addresses = 'localhost'
password_encryption = scram-sha-256
```

`/etc/postgresql/17/main/pg_hba.conf` (no fim do arquivo):

```conf
local   all             postgres                                peer
local   all             agro_migrator                           scram-sha-256
host    agrogestor      agro_app        127.0.0.1/32            scram-sha-256
host    agrogestor      agro_migrator   127.0.0.1/32            scram-sha-256
```

Recarregue:

```bash
sudo systemctl reload postgresql
```

Se a aplicação estiver em outra máquina, veja o **cenário B** antes de abrir
qualquer porta.

## 6. Exportar os dados do PGlite

Na máquina onde está o `.pglite/` (com dev/start parados):

```bash
npm run db:export
npm run db:verify-dump
```

- `db:export` gera `tmp/agrogestor-data.sql` com INSERTs literais, sequences e
  contagens. **Sessões não são migradas** (a menos que você use
  `--include-sessions`): todos farão login novamente.
- `db:verify-dump` aplica as migrations em um PGlite efêmero, importa o dump e
  confere contagem, órfãos e RLS. **Não pule esta etapa.**

Copie o arquivo para a VPS:

```bash
scp tmp/agrogestor-data.sql usuario@SEU_IP:/tmp/agrogestor-data.sql
```

> O dump contém hashes de senha e dados pessoais. Trate como segredo: copie por
> SSH, apague de `/tmp` depois do import e não versiona em git (já está no
> `.gitignore`).

## 7. Importar na VPS

Com o schema já migrado e a aplicação **parada**:

```bash
cd /opt/agrogestor
DATABASE_URL='postgres://agro_migrator:TROQUE_ESTA_SENHA@127.0.0.1:5432/agrogestor?sslmode=disable' \
  npm run db:import -- --file=/tmp/agrogestor-data.sql
```

O import:

1. recusa destino com organizações, a menos que você passe `--truncate`;
2. trunca as tabelas de dados (preserva `app_migration`);
3. desliga triggers/constraints durante a carga;
4. importa os INSERTs e reposiciona sequences/identity;
5. compara as contagens do dump;
6. falha se houver membership/farm/change_log órfão ou tabela sem RLS.

Se o seu usuário de importação não for owner das tabelas nem superuser, a etapa
de desligar triggers falha. Use `agro_migrator` (owner) ou `postgres`.

### 7.1 Contas demo e credenciais

O banco de desenvolvimento pode conter `demo@agrogestor.app` (proprietário e
`is_platform_admin = true`) e `capataz@agrogestor.app`. O import avisa quando
essas contas existem. Antes de abrir o sistema ao público:

1. entre com a conta real e troque a senha;
2. remova ou troque a senha das contas de teste;
3. confira quem realmente é admin de plataforma:
   ```sql
   select id, email, is_platform_admin from app_user order by email;
   update app_user set is_platform_admin = false
    where email = 'demo@agrogestor.app';
   -- promova apenas a conta real:
   update app_user set is_platform_admin = true
    where email = 'seu@dominio.com.br';
   ```
4. não rode `npm run db:seed` em produção.

Sessões do PGlite não são migradas; cada pessoa faz login de novo no Postgres.

## 8. Configurar a aplicação

Instale Node.js 22 (o projeto usa `next start` em Node 22):

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v   # deve ser v22.x
```

Crie `/etc/agrogestor/agrogestor.env` com permissão `600`:

```ini
NODE_ENV=production
HOSTNAME=127.0.0.1
PORT=3000
DATABASE_URL=postgres://agro_app:OUTRA_SENHA_FORTE@127.0.0.1:5432/agrogestor?sslmode=disable
DATABASE_SSL=disable
DATABASE_POOL_MAX=10
DATABASE_CONNECT_TIMEOUT_MS=10000
APP_URL=https://app.seudominio.com.br
```

```bash
sudo useradd --system --create-home --shell /usr/sbin/nologin agrogestor || true
sudo install -d -o agrogestor -g agrogestor /opt/agrogestor
sudo install -d -o root -g agrogestor -m 750 /etc/agrogestor
sudo install -m 600 -o agrogestor -g agrogestor /dev/null /etc/agrogestor/agrogestor.env
# edite o arquivo e cole as variáveis acima
sudo chown -R agrogestor:agrogestor /opt/agrogestor
```

Exemplo de unit systemd em `/etc/systemd/system/agrogestor.service`:

```ini
[Unit]
Description=AgroGestor
After=network.target postgresql.service

[Service]
Type=simple
User=agrogestor
Group=agrogestor
WorkingDirectory=/opt/agrogestor
EnvironmentFile=/etc/agrogestor/agrogestor.env
ExecStart=/usr/bin/npm start
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

Build e start:

```bash
cd /opt/agrogestor
sudo -u agrogestor npm ci
sudo -u agrogestor npm run build
# migrations devem ter sido aplicadas antes do build/start
sudo systemctl daemon-reload
sudo systemctl enable --now agrogestor
sudo systemctl status agrogestor
```

Coloque Nginx/Caddy na frente com HTTPS (Let's Encrypt) e proxy para
`127.0.0.1:3000`. Não rode `db:seed` em produção.

## 9. Checklist de cutover

- [ ] Backup do `.pglite` guardado.
- [ ] `db:export` + `db:verify-dump` aprovados.
- [ ] Migrations aplicadas na VPS (`npm run db:check` sem pendências).
- [ ] `db:import` concluído e conferido.
- [ ] Senhas das contas demo trocadas/removidas e `is_platform_admin` revisado.
- [ ] Login do proprietário funciona.
- [ ] Painel, fazendas, rebanho e financeiro abrem.
- [ ] Sync push/pull de uma mutação funciona.
- [ ] Convite de equipe gera link com o domínio correto.
- [ ] Logs sem erro de permissão/RLS.
- [ ] Backup automático configurado (próxima seção).
- [ ] `.pglite` mantido somente leitura por alguns dias como rollback.

## 10. Backup e restauração

Use o script do repositório (ou copie o conteúdo):

```bash
sudo install -m 750 scripts/backup-postgres.sh /usr/local/bin/agro-backup.sh
```

Ele gera `/var/backups/agrogestor/agrogestor-AAAAMMDD-HHMMSS.dump` e apaga
backups com mais de 30 dias (`BACKUP_RETENTION_DAYS`).

```bash
sudo chmod 750 /usr/local/bin/agro-backup.sh
sudo mkdir -p /var/backups/agrogestor

# guarde a conexão em arquivo 600, não no cron
sudo install -m 600 -o root -g root /dev/null /etc/agrogestor/backup.env
# edite e coloque: DATABASE_URL=postgres://agro_migrator:...@127.0.0.1:5432/agrogestor?sslmode=disable

# teste manual
sudo sh -c '. /etc/agrogestor/backup.env; /usr/local/bin/agro-backup.sh'

# cron diário às 02:15 (o arquivo de cron não contém senha)
echo "15 2 * * * root . /etc/agrogestor/backup.env; /usr/local/bin/agro-backup.sh" \
  | sudo tee /etc/cron.d/agro-backup
```

Teste a restauração em um banco separado, nunca em produção:

```bash
sudo -u postgres createdb agrogestor_restore
sudo -u postgres pg_restore --no-owner --no-privileges \
  -d agrogestor_restore /var/backups/agrogestor/agrogestor-AAAA...dump
```

Guarde uma cópia fora da VPS. Backup na mesma máquina não protege contra perda
da VPS.

## 11. Cenário B: aplicação fora da VPS

Só faça isso com TLS e firewall:

1. No PostgreSQL, gere/instale certificado e ative `ssl = on`.
2. Em `postgresql.conf`: `listen_addresses = '*'` (ou o IP privado).
3. Em `pg_hba.conf`, libere **somente** o IP da aplicação:
   ```conf
   hostssl agrogestor agro_app IP_DA_APLICACAO/32 scram-sha-256
   ```
4. No firewall da VPS, libere 5432 apenas para esse IP (de preferência via
   WireGuard/Tailscale, não público).
5. Na aplicação:
   ```ini
   DATABASE_URL=postgres://agro_app:senha@db.seudominio.com:5432/agrogestor?sslmode=verify-full
   DATABASE_SSL=verify-full
   DATABASE_CA_CERT_FILE=/etc/ssl/certs/ca-postgres.pem
   ```

Nunca use `sslmode=disable` em rede pública. `require` criptografa mas não
valida o certificado; prefira `verify-full`.

## 12. Diagnóstico rápido

| Sintoma | Causa provável | Ação |
|---|---|---|
| `password authentication failed` | `pg_hba.conf` ou senha | confira entrada, `scram-sha-256`, reload |
| `role "app_client" does not exist` | papéis não criados antes das migrations | crie `app_client`/`app_service` como `postgres` e rode `db:migrate` |
| `permission denied for schema public` | grants não aplicados | confirme migrations; `grant usage on schema public` |
| RLS retorna 0 linhas no app | contexto `app.user_id` ausente | consultas de tenant devem passar por `asUser()` |
| `too many connections` | pool alto / `max_connections` baixo | ajuste `DATABASE_POOL_MAX` e o Postgres |
| `db:import` duplica `plan_pkey` | destino não foi truncado | use `--truncate` em destino autorizado |
| import não desliga triggers | usuário não é owner/superuser | rode com `agro_migrator` ou `postgres` |
| `RuntimeError`/abort no PGlite | servidor aberto ou banco corrompido | pare o servidor; restaure backup |

## 13. Rollback

Se precisar voltar antes de o Postgres receber escritas novas:

1. pare a aplicação;
2. remova `DATABASE_URL` do ambiente e volte `PGLITE_DIR=.pglite`;
3. suba a versão anterior;
4. valide login e sync.

Depois que o Postgres começar a receber dados, rollback sem perda exige exportar
o Postgres de volta para PGlite — evite essa situação fazendo o cutover em janela
controlada e mantendo o `.pglite` intacto até a validação.
