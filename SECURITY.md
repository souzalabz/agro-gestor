# Segurança e privacidade — AgroGestor

Este documento descreve os controles de segurança do produto, como verificá-los e
quais riscos ainda dependem da infraestrutura de produção. Ele complementa
[`docs/04-seguranca-lgpd.md`](docs/04-seguranca-lgpd.md), que é a fonte de verdade
de modelo de ameaças e LGPD.

> **Regra:** o gateway de pagamento está fora do escopo. Nenhuma cobrança real é
> processada pelo produto; faturas são manuais.

## Como reportar uma vulnerabilidade

Não abra issue pública com detalhes exploráveis. Envie um e-mail para o
responsável técnico da organização com:

1. versão/commit afetado;
2. passos de reprodução mínimos;
3. impacto observado (dados expostos, ação possível, etc.);
4. sugestão de correção, se houver.

Prazo interno sugerido: triagem em 2 dias úteis; correção de falha crítica em até
72 horas, com teste de regressão antes do deploy.

## Controles implementados

### Autenticação e sessão

- Senha com **scrypt** (`N=32768`, `r=8`, `p=1`), salt aleatório e comparação
  `timingSafeEqual`.
- Sessão opaca: o banco guarda apenas `SHA-256` do token; cookie `httpOnly`,
  `SameSite=Lax`, `Secure` e prefixo `__Host-` em produção.
- Expiração absoluta de 30 dias e por inatividade de 14 dias.
- Login com mensagem genérica, hash fictício para equalizar o tempo de resposta e
  rate limit por IP e por e-mail.
- Senha mínima de 10 caracteres no cadastro.
- `ip` e `user-agent` da sessão são registrados para auditoria; o IP só é aceito
  se for IPv4/IPv6 válido.

### Autorização e isolamento multi-tenant

- RBAC na aplicação (`owner`, `admin`, `manager`, `agronomist`, `field_worker`,
  `finance`, `readonly`) e **RLS** no Postgres.
- `asUser()` abre transação, define `app.user_id` e troca para o papel
  `app_client`; sem esse contexto as policies negam acesso.
- Financeiro, custos, banco, rendimento de carcaça, relatórios e cobrança têm
  policies restritivas por papel.
- `cost_center` respeita o escopo de fazenda também na leitura.
- Convites e membros não chegam a papéis sem acesso à equipe pelo change feed.
- `app_client` só atualiza `full_name` e `phone` em `app_user`; não lê
  `password_hash` nem altera `is_platform_admin`.
- Trigger impede que admin (ou SQL direto) altere o papel de `owner` sem ser
  `owner`.

### Sync e offline

- Push idempotente por `client_mutation_id`, lote máximo de 50 mutações e
  `content-length` limitado.
- Pull e bootstrap filtrados por organização, fazenda e papel.
- Rate limit em push, pull, bootstrap e clima.
- Logout e “baixar dados novamente” limpam IndexedDB e caches locais de clima.
- O change feed nunca replica `token_hash` nem `password_hash`.

### Aplicação web

- CSP, HSTS (produção), `X-Content-Type-Options`, `X-Frame-Options`,
  `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Resource-Policy` e
  `poweredByHeader: false`.
- Redirecionamentos validados por `safeNextPath` (bloqueia `//`, `/\`, CRLF e
  URLs externas).
- Link de convite usa `APP_URL` em produção; host de fallback é sanitizado.
- CSV neutraliza fórmula (`=`, `+`, `-`, `@`, TAB, CR) para evitar execução no
  Excel.
- Nenhum `dangerouslySetInnerHTML`, `eval` ou `new Function` no código.
- Seed de demonstração bloqueado em produção sem `ALLOW_DEMO_SEED=1`.

## Verificações automatizadas

```bash
npm audit --audit-level=high   # dependências
npm test                       # 84 testes, incluindo segurança e RLS
npm run db:verify              # migrations + isolamento e guards em PGlite efêmero
npm run db:doctor              # com DATABASE_URL real: papéis, SSL, migrations e RLS
npx tsc --noEmit
npm run lint
npm run build
```

Casos de segurança cobertos por teste:

- open redirect (`//`, `/\`, CRLF, URL absoluta);
- host e IP de cabeçalho inválidos;
- rate limit com janela e bloqueio;
- CSV formula injection;
- RLS de financeiro, custo, banco, relatório e change feed por papel;
- `app_user.password_hash` negado para `app_client`;
- admin não rebaixa `owner`; trigger de proteção do `owner`;
- convite não reativa membership removido sem convite mais novo;
- `token_hash` ausente do change feed;
- último `owner` não pode ser removido.

## Checklist de produção

Obrigatório:

- [ ] `DATABASE_URL` apontando para Postgres; o runtime não tem fallback PGlite.
      O processo falha de forma explícita sem `DATABASE_URL`.
- [ ] `APP_URL` com HTTPS público (links de convite).
- [ ] Se o banco não estiver em loopback, TLS com `DATABASE_SSL=verify-full` e
      `DATABASE_CA_CERT_FILE`; porta 5432 fechada para a internet.
- [ ] Runbook de migração/cutover seguido: [`docs/16-postgres-vps.md`](docs/16-postgres-vps.md).
- [ ] TLS terminado antes da aplicação; HSTS só é enviado em produção.
- [ ] Conexão da aplicação **não** é owner das tabelas nem superuser.
- [ ] Papéis `app_client` (NOLOGIN, usado por `SET ROLE`) e `app_service`
      (BYPASSRLS, rotinas administrativas nomeadas) provisionados.
- [ ] Backup automatizado com teste de restauração.
- [ ] Logs sem PII e com retenção definida.
- [ ] `npm audit`, `npm test`, `npm run db:verify`, `tsc`, `lint` e `build`
      verdes no commit implantado.

Recomendado:

- [ ] Rate limit distribuído (Postgres/Redis) no lugar do Map em memória.
- [ ] Proxy sobrescrevendo `X-Forwarded-For`; a aplicação confia no primeiro IP.
- [ ] `FORCE ROW LEVEL SECURITY` nas tabelas de tenant após separar a conexão
      de runtime da conexão de migration.
- [ ] Job de retenção/expurgo e exportação/exclusão de dados do titular (LGPD).
- [ ] Monitoramento de falhas de login, 403/429 e erros de constraint.

## Riscos residuais conhecidos

1. **RLS depende de `asUser()`.** A conexão de produção precisa ser
   `app_client`/`app_service`; enquanto o runtime puder conectar como owner,
   queries fora de `asUser()` ignoram policies. `FORCE ROW LEVEL SECURITY` e a
   separação completa de papéis exigem mudança de infraestrutura e estão
   planejadas.
2. **Rate limit em memória.** Em serverless cada instância tem seu próprio
   contador; o limite efetivo é menor que o configurado. Migrar para contador
   persistido antes de escala horizontal.
3. **Dados offline após revogação.** O logout limpa o aparelho, mas um
   dispositivo removido mantém o IndexedDB até abrir o app sem sessão. Revogação
   remota de device é evolução planejada.
4. **Cobrança manual.** Não há gateway; `changePlan`/`markInvoicePaid` são ações
   do tenant. Em produção comercial, baixa de fatura deve ser operação de
   `app_service`/webhook com auditoria e reautenticação.
5. **LGPD incompleta.** Exportação, exclusão/anonimização, consentimento e
   retenção ainda não estão implementados; ver `docs/04-seguranca-lgpd.md`.
6. **PGlite é superuser nos testes.** `db:verify` cobre o caminho `app_client`,
   mas a suíte não prova todos os cenários de um Postgres real. Teste também no
   Supabase/VPS antes de produção.

## Histórico de endurecimento

Migrations `0020` a `0025` (aditivas):

| Migration | Objetivo |
|---|---|
| `0020_app_user_column_grants.sql` | `app_client` só atualiza nome/telefone |
| `0021_owner_role_guard.sql` | trigger protege o papel de `owner` |
| `0022_rls_hardening.sql` | colunas de `app_user` + RLS restritiva por papel |
| `0023_billing_read_roles.sql` | faturas restritas a owner/admin |
| `0024_change_log_team_roles.sql` | equipe fora do change feed de papéis sem acesso |
| `0025_change_log_secrets.sql` | segredos fora do change feed |
