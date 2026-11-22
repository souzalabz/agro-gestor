# Auditoria de segurança defensiva — 22/11/2026

Revisão do próprio produto, com correções e novo teste de intrusão. O gateway de
pagamento não foi alterado nem auditado (fora do escopo por decisão de produto).

## Escopo

- Autenticação, sessão, cookies e recuperação de acesso.
- Autorização por papel, isolamento multi-tenant e RLS.
- Server actions, rotas `/api/v1/**`, sync push/pull/bootstrap e clima.
- Change feed, IndexedDB/outbox e limpeza no logout.
- Headers, CSP, redirects, CSV, dependências e segredos.
- Revisão de LGPD e riscos de infraestrutura.

## Método

1. Revisão de código e das migrations `0001`–`0025`.
2. `npm audit`, `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run
   db:verify` e `npm run build`.
3. Provas manuais de intrusão contra o build de produção local:
   - API sem sessão, organização aleatória e escrita cross-tenant;
   - acesso de `field_worker` a financeiro, contábil, custos, margem, equipe,
     plano e `/admin`;
   - open redirect, host header, rate limit, CSV e IP de cabeçalho.
4. Smoke de headers e login no `next start`.

## Resultado

| Verificação | Resultado |
|---|---|
| `npm audit` | 0 vulnerabilidades |
| `npm test` | 85 testes, 0 falhas |
| `npm run db:verify` | todos os checks |
| `tsc` / `lint` / `build` | verdes |
| API de sync sem sessão | 401 |
| Organização aleatória no pull/push | 403 |
| `field_worker` em telas sensíveis | bloqueado (404/aviso) |
| Pull de `field_worker` | só `farm` e `organization` |
| Open redirect | `next` inválido removido |
| Rate limit de login | 5 tentativas e bloqueio |
| Headers de produção | CSP, HSTS, nosniff, DENY, Referrer-Policy, Permissions-Policy |

## Correções aplicadas

### Banco e RLS

- `0020`: `app_client` só atualiza `full_name` e `phone` em `app_user`.
- `0021`: trigger impede não-owner de alterar o papel de `owner`.
- `0022`: `app_client` não lê `password_hash`; RLS restritiva de financeiro,
  custos, banco, rendimento, relatórios e change feed; escopo de fazenda em
  `cost_center` também na leitura.
- `0023`: faturas restritas a `owner`/`admin`.
- `0024`: `membership`/`membership_farm` fora do change feed de papéis sem
  acesso à equipe.
- `0025`: `token_hash` e `password_hash` nunca entram no change feed.
- `listTeam` passou a selecionar colunas explícitas.
- Convite não reativa membership removido sem convite mais novo.
- Admin não rebaixa outro `owner` no serviço, além do trigger no banco.

### Autenticação e abuso

- Rate limit em login (IP e e-mail), cadastro, push, pull, bootstrap e clima.
- Hash fictício no login de e-mail inexistente para reduzir diferença de tempo.
- Mensagem genérica no cadastro para reduzir enumeração de contas.
- Senha mínima de 10 caracteres.
- IP da sessão validado (IPv4/IPv6) antes de ir ao banco e registrado.
- UUIDv7 falha sem `crypto.getRandomValues` em vez de usar `Math.random`.
- Seed de demonstração bloqueado em produção.

### Aplicação

- CSP, HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`,
  `Permissions-Policy`, `Cross-Origin-Resource-Policy` e `poweredByHeader: false`.
- `safeNextPath`: bloqueia `//`, `/\`, CRLF e URL externa; usado no login,
  cadastro e convite.
- `safeHost` e `APP_URL` obrigatório em produção para link de convite.
- CSV neutraliza fórmula (`=`, `+`, `-`, `@`, TAB, CR).
- Guardas de página para financeiro, contábil, custos, margem, equipe, plano e
  admin.
- Logout limpa IndexedDB e cache local de clima.
- `npm overrides` fixa `postcss@8.5.33` (0 vulnerabilidades).

## Riscos residuais

Os itens abaixo dependem de infraestrutura ou de produto e estão registrados em
[`SECURITY.md`](../SECURITY.md) e [`04-seguranca-lgpd.md`](04-seguranca-lgpd.md):

1. `FORCE ROW LEVEL SECURITY` e separação completa entre conexão de runtime e
   migration.
2. Rate limit em memória; migrar para contador persistido antes de escala
   horizontal.
3. Revogação remota de dispositivo/IndexedDB após remoção de usuário.
4. Baixa manual de fatura e troca de plano sem gateway (cobrança manual por
   design; exige reautenticação/auditoria ao comercializar).
5. Exportação, exclusão/anonimização, consentimento e retenção LGPD.
6. PGlite é superuser; a suíte cobre o caminho `app_client`, mas não substitui
   um teste de RLS em Postgres real.

## Como repetir

```bash
npm audit
npm test
npm run db:verify
npx tsc --noEmit
npm run lint
npm run build
```

Smoke local do build de produção exige Postgres real (VPS/Supabase); PGlite não é
mais usado no runtime:

```powershell
$env:DATABASE_URL="postgres://agro_app:...@host:5432/postgres?sslmode=require"
$env:APP_URL="http://localhost:3005"
$env:PORT="3005"
npm start
```

Em produção: `DATABASE_URL` e `APP_URL` obrigatórios, TLS na borda e conexão de
runtime sem privilégio de owner.
