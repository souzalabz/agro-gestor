# Publicar no GitHub e testar na Vercel

Este guia cobre o caminho **GitHub → Vercel** com o banco PostgreSQL na sua VPS.
Ele não substitui o runbook do banco em [`16-postgres-vps.md`](16-postgres-vps.md).

> **Resumo:** a Vercel não executa o PGlite e não enxerga `127.0.0.1` da sua VPS.
> O app precisa de uma `DATABASE_URL` alcançável pela internet, com TLS. Para
> produção, o mais seguro é manter app e banco na mesma VPS; use a Vercel para
> teste/homologação.

## 1. Antes de publicar: confira segredos

No repositório local:

```bash
git status
git ls-files | findstr /I ".env .pglite tmp"
```

Não podem estar versionados:

- `.env`, `.env.local`, `.env.production`;
- `.pglite/` e backups;
- `tmp/agrogestor-data.sql` (contém hashes de senha);
- chaves, certificados privados e dumps.

O `.gitignore` já cobre esses casos. Se algo sensível já foi commitado, remova do
histórico antes de publicar (não basta apagar no commit seguinte).

## 2. Subir para o GitHub

Crie um repositório **privado** no GitHub e envie a branch principal:

```bash
git remote -v                 # veja se já existe origin
git remote add origin git@github.com:SEU_USUARIO/agrogestor.git
git branch -M main
git push -u origin main
```

Se preferir HTTPS:

```bash
git remote add origin https://github.com/SEU_USUARIO/agrogestor.git
git push -u origin main
```

## 3. Escolher o Postgres para a Vercel

### Opção A — Postgres na VPS com TLS (compatível com este projeto)

É o caminho que usa o banco que você já quer manter. Exige:

- um hostname, por exemplo `db.seudominio.com`, apontando para a VPS;
- PostgreSQL com `ssl = on` e certificado válido;
- porta exposta **somente com TLS** e senha forte;
- firewall/fail2ban e, de preferência, PgBouncer na frente.

Funciona porque as migrations criam `app_client`/`app_service` e o runtime usa
`SET ROLE`. A VPS permite criar `app_service` com `BYPASSRLS` como `postgres`.

> **Risco:** a Vercel não tem IP de saída fixo em todos os planos, então não dá
> para liberar a porta 5432 “só para a Vercel” de forma confiável. Você estará
> expondo um endpoint Postgres autenticado à internet. Use TLS, senha longa,
> `scram-sha-256`, `hostssl` e fail2ban. Para produção, prefira app + banco na
> mesma VPS.

### Opção B — Postgres gerenciado (Neon, Supabase, etc.)

Só funciona se o provedor permitir criar os papéis `app_client` e `app_service`
com os atributos usados pelo projeto — em especial `BYPASSRLS`, que exige
superuser. Muitos planos gerenciados não permitem. O passo a passo do Supabase
está em [`18-supabase.md`](18-supabase.md).

Confira antes de contratar:

```sql
select current_user, rolsuper, rolbypassrls, rolcreaterole
from pg_roles
where rolname = current_user;
```

Se `rolsuper` e `rolcreaterole` forem `false`, as migrations vão falhar ao criar
os papéis. Nesse caso, use a opção A ou um provedor que permita o bootstrap.

## 4. Preparar o Postgres da VPS para a Vercel

No servidor, siga o [`16-postgres-vps.md`](16-postgres-vps.md) até criar:

- banco `agrogestor`;
- `app_client` e `app_service` (como `postgres`);
- `agro_migrator` (migrations; **não** exponha esse usuário);
- `agro_app` (runtime; é o único login usado pela Vercel).

Depois, para acesso remoto:

1. DNS: `db.seudominio.com` → IP da VPS.
2. Certificado TLS (Let's Encrypt via DNS-01 ou certificado público) instalado no
   Postgres/PgBouncer.
3. `postgresql.conf`:
   ```conf
   listen_addresses = '*'
   ssl = on
   ssl_cert_file = '/etc/postgresql/17/main/server.crt'
   ssl_key_file  = '/etc/postgresql/17/main/server.key'
   password_encryption = scram-sha-256
   ```
4. `pg_hba.conf` — somente TLS para o app:
   ```conf
   hostssl agrogestor agro_app 0.0.0.0/0 scram-sha-256
   hostnossl agrogestor agro_app 0.0.0.0/0 reject
   ```
5. Firewall: libere 5432 (ou a porta do PgBouncer) apenas porque a Vercel precisa.
   Se usar PgBouncer, prefira 6432 e mantenha o Postgres em `127.0.0.1`.
6. `fail2ban` para tentativas de autenticação e senha de 32+ caracteres.

Com PgBouncer (recomendado para serverless), a Vercel conecta no pooler e o
pooler conecta no Postgres local. Use **transaction pooling**; o projeto usa
`SET LOCAL` dentro de transação, compatível com esse modo.

Aplique migrations e importe os dados **da sua máquina ou da VPS**, não pelo
build da Vercel:

```bash
# migrations (usuário migrator, nunca o app)
DATABASE_URL='postgres://agro_migrator:SENHA@db.seudominio.com:5432/agrogestor?sslmode=verify-full' \
  npm run db:migrate

# dados atuais (se for migrar)
DATABASE_URL='postgres://agro_migrator:SENHA@db.seudominio.com:5432/agrogestor?sslmode=verify-full' \
  npm run db:import -- --file=tmp/agrogestor-data.sql
```

## 5. Configurar a Vercel

1. **New Project → Import Git Repository** e escolha o repositório.
2. Framework: **Next.js** (detectado automaticamente).
3. Node.js: **22.x** (o `package.json` declara `engines.node >= 22`).
4. Build Command: `npm run build`.
5. Variáveis de ambiente (Production e Preview):

   ```ini
   DATABASE_URL=postgres://agro_app:SENHA_FORTE@db.seudominio.com:5432/agrogestor?sslmode=verify-full
   DATABASE_SSL=verify-full
   DATABASE_POOL_MAX=3
   APP_URL=https://SEU-PROJETO.vercel.app
   ```

   Se o certificado do banco não for de uma CA pública, adicione a CA em base64:

   ```ini
   DATABASE_CA_CERT_BASE64=LS0tLS1CRUdJTi...
   ```

   Gere com:

   ```bash
   base64 -w0 ca-postgres.pem
   ```

   **Não defina** `PGLITE_DIR` nem rode `db:seed` na produção. O runtime não usa
   PGlite; ele existe apenas nos testes.

6. Faça o deploy. Se o primeiro deploy ocorrer antes de você saber a URL, use a
   URL gerada pela Vercel em `APP_URL` e faça um novo deploy. Convites usam essa
   URL; sem ela o app falha de propósito em produção.

7. Região das Functions: escolha a mais próxima da VPS (ex.: São Paulo, `gru1`).
   Latência de ida e volta ao banco importa mais que a região da CDN.

## 6. Migrations e primeiro acesso

O deploy da Vercel **não roda migrations**. Faça na ordem:

1. banco provisionado e migrations aplicadas;
2. import dos dados (se houver);
3. deploy da aplicação;
4. login de um usuário existente ou cadastro do primeiro proprietário.

Se o banco estiver vazio e você não importou dados, abra `/cadastro` e crie a
organização real. Não use o seed de demonstração.

## 7. Checklist de teste na Vercel

- [ ] `APP_URL` igual à URL real da Vercel.
- [ ] Login funciona e a sessão persiste (cookie `__Host-` exige HTTPS; a Vercel
      fornece).
- [ ] Painel, fazendas, rebanho, financeiro e relatórios abrem.
- [ ] Criar uma operação offline e sincronizar (push/pull).
- [ ] Convite gera link com o domínio da Vercel.
- [ ] `/admin` só abre para `is_platform_admin`.
- [ ] Nenhuma conta demo com senha conhecida permanece.
- [ ] `npm audit`, `npm test`, `npm run build` verdes no commit publicado.

## 8. Limitações específicas da Vercel

| Tema | Efeito |
|---|---|
| PGlite | Não funciona: filesystem efêmero e uma conexão por instância. Use Postgres. |
| Conexões | Cada instância serverless abre seu pool; use PgBouncer e `DATABASE_POOL_MAX=2–3`. |
| Egress | IPs de saída não são fixos em todos os planos; firewall por IP não é confiável. |
| Migrations | Não rode no build; execute antes, com `agro_migrator`. |
| Rate limit | O limitador é em memória; na Vercel cada instância tem o seu. Para escala, migrar para contador persistido. |
| Offline | O app funciona como PWA na Vercel; a API de sync fala com o Postgres remoto. |
| Segredos | Use Environment Variables da Vercel; nunca commite `.env`. |

## 9. Diagnóstico

| Sintoma | Causa provável | Ação |
|---|---|---|
| `DATABASE_URL é obrigatório em produção` | env ausente na Vercel | configure a variável e redeploy |
| `ECONNREFUSED` / timeout | Postgres não público ou firewall | confira DNS, `listen_addresses`, firewall, PgBouncer |
| `self signed certificate` | CA não confiada | `DATABASE_SSL=verify-full` + `DATABASE_CA_CERT_BASE64` |
| `password authentication failed` | senha/`pg_hba` | confira `agro_app`, `scram-sha-256`, `hostssl` |
| `too many connections` | pool por função | reduza `DATABASE_POOL_MAX`, ative PgBouncer |
| `role "app_client" does not exist` | migrations não rodaram / papéis não criados | crie como `postgres` e rode `db:migrate` |
| Convite com URL errada | `APP_URL` desatualizada | corrija e redeploy |

## 10. Recomendação final

- **Para testar agora na Vercel:** opção A com TLS e PgBouncer, aceitando o risco
  de exposição do endpoint; ou um provedor gerenciado que permita os papéis.
- **Para produção:** mantenha app e banco na mesma VPS (ou em rede privada),
  atrás de Nginx/Caddy, e use a Vercel apenas para preview/homologação.

## 11. Erro 500 no login na Vercel

O digest mostrado pela Vercel só existe nos logs dela. Para separar configuração
de banco de problema de código, abra:

```text
https://SEU-PROJETO.vercel.app/api/health
```

Respostas possíveis:

| Retorno | Significado | Ação |
|---|---|---|
| `200 {"stage":"ready"}` | banco e schema OK | o erro pode ser credencial/usuário |
| `MISSING_DATABASE_URL` | env não existe no ambiente Production | configure e faça redeploy |
| `MIGRATIONS_MISSING` | conectou, mas `app_user` não existe | rode `npm run db:migrate` no banco |
| `ROLE_CANNOT_LOGIN` | runtime sem permissão em `password_hash` | use `agro_app` com papel padrão `app_service` |
| `28P01` / `28000` | usuário/senha/`pg_hba` | confira a `DATABASE_URL` |
| `42P01` | tabela ausente | migrations não aplicadas |
| `ECONNREFUSED`/timeout | host/porta/firewall | confira pooler, DNS e firewall |

Depois de corrigir, **redeploy** (variáveis novas não entram em deployment
antigo) e veja o log da função `POST /login` em **Vercel → Logs**. Não cole a
stack trace com a senha da `DATABASE_URL`; redija antes.
