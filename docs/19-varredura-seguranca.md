# Varredura de segurança, bugs e endpoints — 28/11/2026

Varredura do repositório no commit que antecede as correções desta rodada.
Objetivo: encontrar brechas, bugs de lógica, rotas vazias e divergências entre
UI, servidor e banco. O gateway de pagamento permanece fora do escopo.

## Método

- Leitura de migrations `docs/db/0001`–`0029`, `db/pg.ts`, autenticação, RBAC,
  serviços, server actions, rotas `/api/v1/**`, componentes e offline.
- `npm audit`, `npx tsc --noEmit`, `npm run lint`, `npm test`,
  `npm run db:verify` e `npm run build`.
- Teste do importador em um PGlite exposto via protocolo PostgreSQL.
- Revisão dos achados de três agentes (QA, backend e frontend), com confirmação
  manual dos pontos duvidosos.

## Resultado

| Verificação | Resultado |
|---|---|
| `npm audit` | 0 vulnerabilidades |
| `npm test` | 90 testes, 0 falhas |
| `npm run db:verify` | todos os checks |
| `tsc` / `lint` / `build` | verdes |
| Rotas | todas com handler; nenhuma rota vazia |
| Endpoints | `/api/v1/weather` e `/api/v1/sync/{pull,push,bootstrap}` com auth e validação |

## Corrigido nesta rodada

| # | Severidade | Achado | Correção |
|---|---|---|---|
| 1 | P0 | Cache IndexedDB global: troca de usuário/org ou sessão expirada deixava dados do tenant anterior no dispositivo | `ensureOfflineScope(userId, orgId)` limpa o cache ao trocar escopo; provider recebe usuário/org e limpa antes de sincronizar (`lib/offline/sync.ts`, `components/offline/offline-provider.tsx`, `app/(app)/layout.tsx`) |
| 2 | P0 | `app_service` sem privilégios nas tabelas criadas em 0004+ (admin/cobrança quebravam) | `0026_app_service_grants.sql` + verificação em `db:verify` |
| 3 | P1 | `dismissConflict` aceitava qualquer membro ativo, ignorando RBAC | passou a usar `asUser` + `canResolveConflicts` |
| 4 | P1 | `/relatorios` e dashboard mostravam financeiro para papéis sem acesso | `canViewFinance` filtra relatórios, aba financeira e alerta/stat do painel |
| 5 | P1 | Convite podia ter `role='owner'` por SQL direto | `0028_invitation_role.sql` com `CHECK (role <> 'owner') not valid` |
| 6 | P1 | `audit_log`/`change_log` antigos podiam conter `token_hash` | `0027_audit_secrets.sql` remove hashes do before/after e limpa histórico |
| 7 | P1 | `dismissConflict`, relatórios e dashboard não tinham teste/guard de papel | testes adicionados e guards de UI/servidor |
| 8 | P2 | `settleFinanceEntry` apagava conta e baixava título já pago/cancelado | só altera `account_id` quando enviado; exige `status='open'` e `deleted_at is null` |
| 9 | P2 | `farm_id` inválido no pull virava 500 | validação Zod de UUID → 400 |
| 10 | P2 | Push aceitava corpo sem `Content-Length` (chunked) sem limite real | leitura limitada a 1 MB no stream → 413 |
| 11 | P2 | `safeIp` aceitava IPv6 inválido e quebrava `session.ip` | validação com `node:net.isIP` |
| 12 | P2 | Import truncava todas as tabelas de `public` (perigoso em Supabase) | lista explícita do dump + `session`; nunca toca tabelas alheias |
| 13 | P2 | `membership_read`/`app_user_read` expunham equipe/perfis a qualquer membro | `0029_team_read_roles.sql` restringe a owner/admin/manager (self sempre visível) |
| 14 | P2 | `listPendingInvitations` retornava `token_hash` | select explícito sem hash |
| 15 | P2 | `getSession` carregava `password_hash` no contexto de sessão | `SessionUser` sem `passwordHash`; select por colunas |
| 16 | P2 | Rate limit podia crescer sem limite com chaves forjadas | eviction dos baldes mais antigos ao atingir 10k |
| 17 | P2 | Login aceitava senha sem tamanho máximo | `.max(200)` no schema |
| 18 | P2 | `requireActiveOrg` mentia no tipo quando não havia org ativa | redireciona para `/painel` |
| 19 | P2 | Sem `error.tsx`, `global-error.tsx`, `not-found.tsx` ou `loading.tsx`; erro de Postgres caía em página inglesa do Next | boundaries em pt-BR no root e no grupo `(app)` |
| 20 | P3 | `app_user`/`membership` com colunas desnecessárias em queries de UI | selects explícitos |

Migrations adicionadas: `0026`–`0029`.

## Achados abertos (não corrigidos nesta rodada)

### P1

1. **`FORCE ROW LEVEL SECURITY` ausente + `app_service` com `BYPASSRLS`**
   - Evidência: `docs/db/*.sql` não têm `force row level security`; `db/pg.ts`
     admite conexão owner/BYPASSRLS; `asUser()` é a única barreira.
   - Impacto: uma query nova fora de `asUser()` pode vazar cross-tenant.
   - Correção: separar `asService()` auditado, remover `BYPASSRLS` do runtime e
     aplicar `FORCE RLS`; teste RLS-00 no Postgres real.

2. **Referências cross-farm em mutações de sync**
   - Evidência: `insertHealthEvent`, `insertReproductionEvent`, `insertHarvest`,
     `insertFinanceEntry` e `insertFieldOperation` aceitam `farm_id` do payload
     e referenciam animal/talhão/lote/centro só com FK por `org_id`.
   - Impacto: membro restrito à Fazenda A grava evento em A apontando para
     recurso da Fazenda B; integridade e possível vazamento de existência.
   - Correção: validar o `farm_id` do recurso referenciado no servidor e/ou
     FKs compostas `(id, org_id, farm_id)`.

3. **Cobrança manual auto-baixável e trial resetável**
   - Evidência: `markInvoicePaid` (`server/services/billing.ts`) reativa a
     organização; `changePlan` aceita `trial` e renova 14 dias.
   - Impacto: owner/admin ativa a própria conta sem pagamento e reabre trial.
   - Correção: baixa de fatura em `app_service`/webhook auditado; bloquear trial
     repetido. Gateway fora do escopo, mas a autorização é do produto.

4. **Verificação de e-mail ausente**
   - Evidência: cadastro aceita qualquer e-mail; convite auto-aceito após
     cadastro com o e-mail convidado.
   - Impacto: quem possui o link do convite pode registrar o e-mail antes do
     destinatário; squatting de e-mail.
   - Correção: confirmação de e-mail antes de ativar membership; token de uso
     único; auditoria do aceite.

### P2

5. **Concorrência/idempotência no sync**
   - `transferStock`, `countStock`, `matchBankTransaction`, `settleFinanceEntry`,
     `archiveHealthSchedule` e `runReportSchedule` fazem checagem de
     idempotência fora da transação e/ou insert sem `onConflictDoNothing`.
   - Retry concorrente pode gerar `23505`/`ALREADY_EXISTS` em vez de `duplicate`.

6. **`rememberMutation` fora da transação da mutação**
   - Se o processo cair entre a escrita e o registro, o retry reaplica.

7. **Bootstrap limitado a 2.000 eventos**
   - `complete=false` e repuxo integral; tabelas cujo change feed começou depois
     podem ficar sem backfill. Resposta também não limita animais/fazendas.

8. **`pull` com `farm_id` tem cursor por fazenda**
   - `next_seq` é da última seq daquela fazenda, não global; trocar de filtro
     pode perder mudanças intermediárias.

9. **Rate limit em memória**
   - Em serverless cada instância tem o próprio contador; usar Redis/Postgres.
   - A eviction corrige crescimento, não a eficácia distribuída.

10. **Logs com possível PII/SQL**
    - `console.error(error)` em rotas/serviços pode imprimir `query`/`params`.
    - Logar `code`, `request_id`, `org_id` e mensagem sanitizada.

11. **Runner de migrations sem advisory lock**
    - Dois deploys simultâneos podem disputar `app_migration`; aplicar arquivo +
      registro na mesma transação, com lock.

12. **Divergência docs × código no financeiro para `manager`**
    - `docs/04` diz manager **R**; `canManageFinance` e policies de escrita
      incluem manager. Decidir e alinhar (produto + RLS + UI).

13. **Auditoria imutável só em 4 tabelas**
    - Financeiro, sanidade, rebanho e frota vão apenas para `change_log`
      (retenção curta). Requisito LGPD/auditoria de 5 anos não é atendido.

14. **LGPD incompleta**
    - Sem exportação, exclusão/anonimização, consentimento ou job de retenção.

15. **Sessão não rotaciona em troca de org/papel**
    - Token antigo continua válido; não há “sair de todos os dispositivos”.

16. **`device_id` do push não é validado**
    - Usuário pode atribuir mutações a UUID arbitrário.

17. **CSRF/origin explícito ausente**
    - Depende de `SameSite=Lax` e da checagem do Next; o documento pede
      validação explícita em mutações sensíveis.

18. **CSP com `script-src 'unsafe-inline'`**
    - Hardening; migrar para nonce/hash.

### P3

19. Ações `void` (`updateRoleAction`, `removeMemberAction`, `archiveFarmAction`,
    `resolveConflictAction`) ignoram `{ok:false}` e redirecionam sem mensagem.
20. Sem “esqueci a senha”, “alterar senha”, “sair de todos” e exclusão de conta.
21. Token de convite no path; preview revela e-mail/papel.
22. Política de senha não bloqueia senhas comuns/vazadas.
23. Timestamps `updated_at` sem trigger em várias tabelas financeiras.
24. `resolveConflict` não valida `category` contra o enum nem `tableName`.
25. `updateAnimal` pode criar conflitos duplicados em retries antes da
    idempotência.
26. `rotateInvitation` não é usado pela UI e usa `created_at` antigo para a
    regra de reativação.
27. `manifest` sem ícones 192/512 e sem `id`/`shortcuts`.
28. Navegação mobile mostra itens sem acesso; UI não filtra tudo por papel.

## Falsos positivos verificados

- **`SET ROLE app_client` com sessão `agro_app` e papel padrão `app_service`**:
  funciona porque o `session_user` (`agro_app`) é membro de `app_client`; a
  checagem de `SET ROLE` usa o session user, não o `current_user`.
- **`farm_write` de admin sem escopo de fazenda**: a matriz do `docs/04` dá
  admin **RW** sem asterisco; o comportamento é intencional. Se admin deve ser
  escopado, é decisão de produto.
- **`currentPeriod` anual**: `new Date(ano+1, mês, 0)` fecha no último dia do
  mês anterior do ano seguinte, ou seja, 12 meses — está correto.
- **`/admin` 404 para não-admin**: comportamento intencional, não endpoint nulo.
- **`return null` quando não há org ativa**: o layout do grupo `(app)` intercepta
  antes; não é tela em branco alcançável hoje, mas é anti-padrão.

## Recomendação

1. Resolver os P1 abertos antes de multi-tenant real: `FORCE RLS`, validação
   cross-farm, cobrança e verificação de e-mail.
2. Adicionar a suíte `tests/rls/` com `RLS-00` e casos por papel/fazenda; hoje a
   cobertura é boa em sync, mas não prova todos os caminhos de serviço.
3. Migrar rate limit para armazenamento persistente e sanitizar logs.
4. Implementar LGPD exportação/exclusão/retenção e auditoria longa.
